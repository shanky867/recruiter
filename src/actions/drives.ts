"use server";

import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { z } from "zod";
import { dbAdmin } from "@/db";
import {
  applications,
  drivePositions,
  driveRounds,
  formFields,
  forms,
  notifications,
  recruitmentDrives,
  roundEvaluators,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { assertClubPermission } from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";
import {
  createDriveSchema,
  formFieldInputSchema,
  positionInputSchema,
  roundInputSchema,
  updateDriveSchema,
} from "@/lib/security/drive-validators";
import { generateUuidV7 } from "@/lib/utils/uuidv7";

export interface DriveActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  driveId?: string;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

function parseOptionalDate(raw: string): Date | null {
  if (!raw.trim()) return null;
  const ts = Date.parse(raw);
  return Number.isNaN(ts) ? null : new Date(ts);
}

export async function createDriveAction(
  _prev: DriveActionResult,
  formData: FormData,
): Promise<DriveActionResult> {
  const parsed = createDriveSchema.safeParse({
    clubId: formData.get("clubId"),
    title: formData.get("title"),
    slug: formData.get("slug"),
    description: formData.get("description") ?? "",
    opensAt: formData.get("opensAt") ?? "",
    closesAt: formData.get("closesAt") ?? "",
    maxRolesPerApplicant: formData.get("maxRolesPerApplicant") ?? 2,
    dualRoleOfferPolicy: formData.get("dualRoleOfferPolicy") ?? "PICK_ONE",
    anonymousR1: formData.get("anonymousR1") === "on",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid drive details",
    };
  }

  const data = parsed.data;
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, data.clubId, "drive.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const existing = await dbAdmin
    .select({ id: recruitmentDrives.id })
    .from(recruitmentDrives)
    .where(
      and(
        eq(recruitmentDrives.clubId, data.clubId),
        eq(recruitmentDrives.slug, data.slug),
      ),
    )
    .limit(1);

  if (existing[0]) {
    return { ok: false, error: `Drive slug "${data.slug}" already exists.` };
  }

  const created = await dbAdmin.transaction(async (tx) => {
    const [drive] = await tx
      .insert(recruitmentDrives)
      .values({
        clubId: data.clubId,
        title: data.title,
        slug: data.slug,
        description: data.description || null,
        opensAt: parseOptionalDate(data.opensAt),
        closesAt: parseOptionalDate(data.closesAt),
        maxRolesPerApplicant: data.maxRolesPerApplicant,
        dualRoleOfferPolicy: data.dualRoleOfferPolicy,
        anonymousR1: data.anonymousR1,
        createdBy: ctx!.effectiveUserId,
      })
      .returning();

    const [form] = await tx
      .insert(forms)
      .values({
        clubId: data.clubId,
        ownerType: "RECRUITMENT_DRIVE",
        ownerId: drive.id,
        title: `${data.title} Application Form`,
      })
      .returning();

    await tx.insert(formFields).values({
      formId: form.id,
      positionId: null,
      fieldType: "URL",
      label: "Resume / Portfolio Link (Google Drive or GitHub)",
      helpText: "Must be a valid https:// link with view access enabled.",
      isRequired: true,
      sortOrder: 0,
    });

    return drive;
  });

  revalidatePath("/club");
  return {
    ok: true,
    driveId: created.id,
    message: `Created draft drive "${created.title}".`,
  };
}

export async function updateDriveAction(
  payload: unknown,
): Promise<DriveActionResult> {
  const parsed = updateDriveSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid drive update",
    };
  }

  const data = parsed.data;
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, data.clubId, "drive.manage", {
      driveId: data.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [previous] = await dbAdmin
    .select()
    .from(recruitmentDrives)
    .where(
      and(
        eq(recruitmentDrives.id, data.driveId),
        eq(recruitmentDrives.clubId, data.clubId),
      ),
    )
    .limit(1);

  if (!previous) {
    return { ok: false, error: "Drive not found." };
  }

  if (data.status === "OPEN") {
    const posRows = await dbAdmin
      .select({ id: drivePositions.id })
      .from(drivePositions)
      .where(eq(drivePositions.driveId, data.driveId))
      .limit(1);

    if (posRows.length === 0) {
      return {
        ok: false,
        error: "Add at least one open position before publishing this drive.",
      };
    }
  }

  const now = new Date();
  const archivedAt =
    data.status === "ARCHIVED"
      ? (previous.archivedAt ?? now)
      : previous.archivedAt;
  const dpdpPurgeDueAt =
    data.status === "ARCHIVED" && archivedAt
      ? new Date(archivedAt.getTime() + 180 * 24 * 60 * 60 * 1000)
      : previous.dpdpPurgeDueAt;

  await dbAdmin
    .update(recruitmentDrives)
    .set({
      title: data.title,
      slug: data.slug,
      description: data.description || null,
      status: data.status,
      opensAt: parseOptionalDate(data.opensAt),
      closesAt: parseOptionalDate(data.closesAt),
      maxRolesPerApplicant: data.maxRolesPerApplicant,
      dualRoleOfferPolicy: data.dualRoleOfferPolicy,
      anonymousR1: data.anonymousR1,
      archivedAt,
      dpdpPurgeDueAt,
      updatedAt: now,
    })
    .where(eq(recruitmentDrives.id, data.driveId));

  if (previous.status !== data.status && data.status === "OPEN") {
    await appendAuditLog({
      clubId: data.clubId,
      actorUserId: ctx!.realActorId,
      impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
      action: "drive.publish",
      targetType: "recruitment_drive",
      targetId: data.driveId,
      diffJson: { from: previous.status, to: data.status },
      ip: await clientIp(),
    });
  }

  revalidatePath("/club");
  revalidatePath("/clubs");
  revalidatePath("/c");
  return { ok: true, message: `Drive saved (${data.status}).` };
}

export async function duplicateDriveAction(
  clubId: string,
  sourceDriveId: string,
): Promise<DriveActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, clubId, "drive.manage", {
      driveId: sourceDriveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [source] = await dbAdmin
    .select()
    .from(recruitmentDrives)
    .where(
      and(
        eq(recruitmentDrives.id, sourceDriveId),
        eq(recruitmentDrives.clubId, clubId),
      ),
    )
    .limit(1);

  if (!source) return { ok: false, error: "Source drive not found." };

  const newDrive = await dbAdmin.transaction(async (tx) => {
    const suffix = Date.now().toString(36).slice(-4);
    const [cloned] = await tx
      .insert(recruitmentDrives)
      .values({
        clubId,
        title: `${source.title} (Copy)`,
        slug: `${source.slug}-copy-${suffix}`.slice(0, 60),
        description: source.description,
        status: "DRAFT",
        maxRolesPerApplicant: source.maxRolesPerApplicant,
        dualRoleOfferPolicy: source.dualRoleOfferPolicy,
        anonymousR1: source.anonymousR1,
        createdBy: ctx!.effectiveUserId,
      })
      .returning();

    const oldPositions = await tx
      .select()
      .from(drivePositions)
      .where(eq(drivePositions.driveId, sourceDriveId))
      .orderBy(asc(drivePositions.sortOrder));

    const posMap = new Map<string, string>();
    for (const pos of oldPositions) {
      const [newPos] = await tx
        .insert(drivePositions)
        .values({
          driveId: cloned.id,
          clubId,
          domainId: pos.domainId,
          title: pos.title,
          description: pos.description,
          seats: pos.seats,
          targetRoleId: pos.targetRoleId,
          openToAll: pos.openToAll,
          allowedCampuses: pos.allowedCampuses,
          allowedBranches: pos.allowedBranches,
          allowedSemesters: pos.allowedSemesters,
          sortOrder: pos.sortOrder,
        })
        .returning({ id: drivePositions.id });

      posMap.set(pos.id, newPos.id);

      const rounds = await tx
        .select()
        .from(driveRounds)
        .where(eq(driveRounds.positionId, pos.id))
        .orderBy(asc(driveRounds.roundNumber));

      for (const r of rounds) {
        const [newRound] = await tx
          .insert(driveRounds)
          .values({
            driveId: cloned.id,
            positionId: newPos.id,
            clubId,
            roundNumber: r.roundNumber,
            name: r.name,
            mode: r.mode,
            defaultVenue: r.defaultVenue,
            defaultMeetingUrl: r.defaultMeetingUrl,
            questionRecipeJson: r.questionRecipeJson,
          })
          .returning({ id: driveRounds.id });

        const evals = await tx
          .select({ userId: roundEvaluators.userId })
          .from(roundEvaluators)
          .where(eq(roundEvaluators.roundId, r.id));

        if (evals.length > 0) {
          await tx.insert(roundEvaluators).values(
            evals.map((ev) => ({
              roundId: newRound.id,
              userId: ev.userId,
              clubId,
              assignedBy: ctx!.effectiveUserId,
            })),
          );
        }
      }
    }

    const [sourceForm] = await tx
      .select()
      .from(forms)
      .where(
        and(
          eq(forms.ownerType, "RECRUITMENT_DRIVE"),
          eq(forms.ownerId, sourceDriveId),
        ),
      )
      .limit(1);

    if (sourceForm) {
      const [newForm] = await tx
        .insert(forms)
        .values({
          clubId,
          ownerType: "RECRUITMENT_DRIVE",
          ownerId: cloned.id,
          title: `${cloned.title} Form`,
          description: sourceForm.description,
        })
        .returning({ id: forms.id });

      const fields = await tx
        .select()
        .from(formFields)
        .where(eq(formFields.formId, sourceForm.id))
        .orderBy(asc(formFields.sortOrder));

      if (fields.length > 0) {
        await tx.insert(formFields).values(
          fields.map((f) => ({
            formId: newForm.id,
            positionId: f.positionId ? (posMap.get(f.positionId) ?? null) : null,
            fieldType: f.fieldType,
            label: f.label,
            helpText: f.helpText,
            isRequired: f.isRequired,
            optionsJson: f.optionsJson,
            validationJson: f.validationJson,
            sortOrder: f.sortOrder,
          })),
        );
      }
    }

    return cloned;
  });

  revalidatePath("/club");
  return {
    ok: true,
    driveId: newDrive.id,
    message: `Duplicated into draft "${newDrive.title}".`,
  };
}

export async function upsertPositionAction(
  payload: unknown,
): Promise<DriveActionResult> {
  const parsed = positionInputSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid position",
    };
  }

  const data = parsed.data;
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, data.clubId, "drive.manage", {
      domainId: data.domainId,
      driveId: data.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (data.positionId) {
    await dbAdmin
      .update(drivePositions)
      .set({
        domainId: data.domainId,
        title: data.title,
        description: data.description || null,
        seats: data.seats,
        targetRoleId: data.targetRoleId,
        openToAll: data.openToAll,
        allowedCampuses: data.allowedCampuses,
        allowedBranches: data.allowedBranches,
        allowedSemesters: data.allowedSemesters,
      })
      .where(
        and(
          eq(drivePositions.id, data.positionId),
          eq(drivePositions.driveId, data.driveId),
        ),
      );
  } else {
    await dbAdmin.transaction(async (tx) => {
      const [pos] = await tx
        .insert(drivePositions)
        .values({
          driveId: data.driveId,
          clubId: data.clubId,
          domainId: data.domainId,
          title: data.title,
          description: data.description || null,
          seats: data.seats,
          targetRoleId: data.targetRoleId,
          openToAll: data.openToAll,
          allowedCampuses: data.allowedCampuses,
          allowedBranches: data.allowedBranches,
          allowedSemesters: data.allowedSemesters,
        })
        .returning({ id: drivePositions.id });

      // Default 2-round pipeline initialized per position (`DEC-029`)
      await tx.insert(driveRounds).values([
        {
          driveId: data.driveId,
          positionId: pos.id,
          clubId: data.clubId,
          roundNumber: 1,
          name: "Form Screening",
          mode: "ASYNC_FORM",
        },
        {
          driveId: data.driveId,
          positionId: pos.id,
          clubId: data.clubId,
          roundNumber: 2,
          name: "Domain Interview",
          mode: "ONLINE",
          questionRecipeJson: { easy: 2, medium: 2, hard: 1, tags: [] },
        },
      ]);
    });
  }

  revalidatePath("/club");
  return { ok: true, message: `Saved position "${data.title}".` };
}

export async function deletePositionAction(
  clubId: string,
  driveId: string,
  positionId: string,
): Promise<DriveActionResult> {
  const ctx = await getAuthContext();
  const [pos] = await dbAdmin
    .select({ domainId: drivePositions.domainId })
    .from(drivePositions)
    .where(eq(drivePositions.id, positionId))
    .limit(1);

  if (!pos) return { ok: false, error: "Position not found." };

  try {
    await assertClubPermission(ctx, clubId, "drive.manage", {
      domainId: pos.domainId,
      driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  await dbAdmin.delete(drivePositions).where(eq(drivePositions.id, positionId));
  revalidatePath("/club");
  return { ok: true, message: "Position deleted." };
}

export async function saveFormFieldsAction(input: {
  clubId: string;
  driveId: string;
  formId: string;
  fields: unknown[];
}): Promise<DriveActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "drive.manage", {
      driveId: input.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const parsedFields: z.infer<typeof formFieldInputSchema>[] = [];
  for (let i = 0; i < input.fields.length; i++) {
    const res = formFieldInputSchema.safeParse({
      ...(input.fields[i] as Record<string, unknown>),
      sortOrder: i,
    });
    if (!res.success) {
      return {
        ok: false,
        error: `Field #${i + 1}: ${res.error.issues[0]?.message ?? "Invalid field"}`,
      };
    }
    parsedFields.push(res.data);
  }

  await dbAdmin.transaction(async (tx) => {
    await tx.delete(formFields).where(eq(formFields.formId, input.formId));
    if (parsedFields.length > 0) {
      await tx.insert(formFields).values(
        parsedFields.map((f, idx) => ({
          id: f.id ?? generateUuidV7(),
          formId: input.formId,
          positionId: f.positionId,
          fieldType: f.fieldType,
          label: f.label,
          helpText: f.helpText || null,
          isRequired: f.isRequired,
          optionsJson: f.optionsJson ?? null,
          validationJson: f.validationJson ?? null,
          sortOrder: idx,
        })),
      );
    }
  });

  revalidatePath("/club");
  revalidatePath("/c");
  return { ok: true, message: "Form fields saved." };
}

export async function savePositionRoundsAction(input: {
  clubId: string;
  driveId: string;
  positionId: string;
  rounds: unknown[];
}): Promise<DriveActionResult> {
  const [pos] = await dbAdmin
    .select({ domainId: drivePositions.domainId })
    .from(drivePositions)
    .where(eq(drivePositions.id, input.positionId))
    .limit(1);

  if (!pos) return { ok: false, error: "Position not found." };

  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "drive.manage", {
      domainId: pos.domainId,
      driveId: input.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const parsedRounds: z.infer<typeof roundInputSchema>[] = [];
  for (let i = 0; i < input.rounds.length; i++) {
    const res = roundInputSchema.safeParse({
      ...(input.rounds[i] as Record<string, unknown>),
      roundNumber: i + 1,
    });
    if (!res.success) {
      return {
        ok: false,
        error: `Round #${i + 1}: ${res.error.issues[0]?.message ?? "Invalid round"}`,
      };
    }
    parsedRounds.push(res.data);
  }

  if (parsedRounds.length === 0) {
    return { ok: false, error: "Each position must have at least 1 round." };
  }

  await dbAdmin.transaction(async (tx) => {
    const existing = await tx
      .select({ id: driveRounds.id })
      .from(driveRounds)
      .where(eq(driveRounds.positionId, input.positionId));
    const existingIds = new Set(existing.map((e) => e.id));
    const incomingIds = new Set(
      parsedRounds.map((r) => r.id).filter((id): id is string => Boolean(id)),
    );

    for (const oldId of existingIds) {
      if (!incomingIds.has(oldId)) {
        await tx.delete(driveRounds).where(eq(driveRounds.id, oldId));
      }
    }

    // Offset round numbers temporarily to avoid unique collisions on reorder
    for (let i = 0; i < parsedRounds.length; i++) {
      const r = parsedRounds[i];
      if (r.id && existingIds.has(r.id)) {
        await tx
          .update(driveRounds)
          .set({ roundNumber: 100 + i })
          .where(eq(driveRounds.id, r.id));
      }
    }

    for (let i = 0; i < parsedRounds.length; i++) {
      const r = parsedRounds[i];
      let roundId = r.id && existingIds.has(r.id) ? r.id : undefined;

      if (roundId) {
        await tx
          .update(driveRounds)
          .set({
            roundNumber: i + 1,
            name: r.name,
            mode: r.mode,
            defaultVenue: r.defaultVenue || null,
            defaultMeetingUrl: r.defaultMeetingUrl || null,
            questionRecipeJson: r.questionRecipeJson ?? null,
          })
          .where(eq(driveRounds.id, roundId));
      } else {
        const [inserted] = await tx
          .insert(driveRounds)
          .values({
            driveId: input.driveId,
            positionId: input.positionId,
            clubId: input.clubId,
            roundNumber: i + 1,
            name: r.name,
            mode: r.mode,
            defaultVenue: r.defaultVenue || null,
            defaultMeetingUrl: r.defaultMeetingUrl || null,
            questionRecipeJson: r.questionRecipeJson ?? null,
          })
          .returning({ id: driveRounds.id });
        roundId = inserted.id;
      }

      await tx
        .delete(roundEvaluators)
        .where(eq(roundEvaluators.roundId, roundId));

      if (r.evaluatorUserIds.length > 0) {
        await tx.insert(roundEvaluators).values(
          Array.from(new Set(r.evaluatorUserIds)).map((uid) => ({
            roundId,
            userId: uid,
            clubId: input.clubId,
            assignedBy: ctx!.effectiveUserId,
          })),
        );
      }
    }
  });

  revalidatePath("/club");
  return { ok: true, message: "Round pipeline saved." };
}

export async function grantLateOverrideAction(input: {
  clubId: string;
  driveId: string;
  applicationId: string;
  hours: number;
}): Promise<DriveActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "drive.manage", {
      driveId: input.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const until = new Date(
    Date.now() + Math.max(1, Math.min(168, input.hours)) * 3600 * 1000,
  );

  const [updated] = await dbAdmin
    .update(applications)
    .set({
      lateOverrideUntil: until,
      lateOverrideBy: ctx!.effectiveUserId,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(applications.id, input.applicationId),
        eq(applications.clubId, input.clubId),
      ),
    )
    .returning({ applicantUserId: applications.applicantUserId });

  if (!updated) return { ok: false, error: "Application not found." };

  await dbAdmin.insert(notifications).values({
    userId: updated.applicantUserId,
    clubId: input.clubId,
    type: "DEADLINE_OVERRIDE",
    title: "Late submission window granted",
    body: `You have been granted an extended submission window until ${until.toLocaleString()}.`,
    actionUrl: "/dashboard",
  });

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "drive.deadline_override",
    targetType: "application",
    targetId: input.applicationId,
    diffJson: { lateOverrideUntil: until.toISOString() },
    ip: await clientIp(),
  });

  return { ok: true, message: `Late override granted for ${input.hours}h.` };
}
