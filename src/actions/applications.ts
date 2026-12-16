"use server";

import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { dbAdmin, withUserContext } from "@/db";
import {
  applications,
  drivePositions,
  driveRounds,
  formFields,
  forms,
  notifications,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  canEditApplication,
  checkPositionEligibility,
} from "@/lib/recruitment/eligibility";
import { validateFormAnswers } from "@/lib/recruitment/form-validator";
import { checkRateLimit } from "@/lib/security/rate-limit";

export interface ApplicationActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
}

export async function saveApplicationDraftAction(input: {
  driveId: string;
  positionIds: string[];
  answers: Record<string, unknown>;
}): Promise<ApplicationActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Please log in first." };

  const [drive] = await dbAdmin
    .select()
    .from(recruitmentDrives)
    .where(eq(recruitmentDrives.id, input.driveId))
    .limit(1);

  if (!drive || drive.status !== "OPEN") {
    return { ok: false, error: "This recruitment drive is not open." };
  }

  const uniquePositions = Array.from(new Set(input.positionIds));
  if (uniquePositions.length === 0) {
    return { ok: false, error: "Select at least one role to save a draft." };
  }
  if (uniquePositions.length > drive.maxRolesPerApplicant) {
    return {
      ok: false,
      error: `You can apply to at most ${drive.maxRolesPerApplicant} role(s) in this drive.`,
    };
  }

  const posRows = await dbAdmin
    .select()
    .from(drivePositions)
    .where(
      and(
        eq(drivePositions.driveId, drive.id),
        inArray(drivePositions.id, uniquePositions),
      ),
    );

  if (posRows.length !== uniquePositions.length) {
    return { ok: false, error: "One or more selected roles are invalid." };
  }

  for (const pos of posRows) {
    const elig = checkPositionEligibility(ctx.profile, pos);
    if (!elig.eligible) {
      return {
        ok: false,
        error: `Ineligible for ${pos.title}: ${elig.reasons.join("; ")}`,
      };
    }
  }

  await withUserContext(ctx.effectiveUserId, async (tx) => {
    for (const pos of posRows) {
      const [existing] = await tx
        .select()
        .from(applications)
        .where(
          and(
            eq(applications.positionId, pos.id),
            eq(applications.applicantUserId, ctx.effectiveUserId),
          ),
        )
        .limit(1);

      if (existing) {
        if (existing.status === "DRAFT") {
          await tx
            .update(applications)
            .set({ answersJson: input.answers, updatedAt: new Date() })
            .where(eq(applications.id, existing.id));
        }
      } else {
        await tx.insert(applications).values({
          driveId: drive.id,
          positionId: pos.id,
          clubId: drive.clubId,
          applicantUserId: ctx.effectiveUserId,
          status: "DRAFT",
          answersJson: input.answers,
        });
      }
    }
  });

  return { ok: true, message: "Draft saved to server." };
}

export async function submitApplicationsAction(input: {
  driveId: string;
  positionIds: string[];
  answers: Record<string, unknown>;
  dpdpConsent: boolean;
}): Promise<ApplicationActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Please log in first." };

  if (!input.dpdpConsent) {
    return {
      ok: false,
      error: "Please accept the DPDP privacy consent notice before submitting.",
    };
  }

  const rate = await checkRateLimit(`submit:${ctx.effectiveUserId}`, 20, 3600);
  if (!rate.allowed) {
    return { ok: false, error: "Too many submission attempts. Try again later." };
  }

  const [drive] = await dbAdmin
    .select()
    .from(recruitmentDrives)
    .where(eq(recruitmentDrives.id, input.driveId))
    .limit(1);

  if (!drive) return { ok: false, error: "Drive not found." };

  const uniquePositions = Array.from(new Set(input.positionIds));
  if (uniquePositions.length === 0) {
    return { ok: false, error: "Select at least one role to apply." };
  }

  const existingApps = await dbAdmin
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.driveId, drive.id),
        eq(applications.applicantUserId, ctx.effectiveUserId),
        ne(applications.status, "WITHDRAWN"),
      ),
    );

  const existingByPos = new Map(existingApps.map((a) => [a.positionId, a]));
  const totalDistinctRoles = new Set([
    ...existingApps
      .filter((a) => a.status !== "DRAFT")
      .map((a) => a.positionId),
    ...uniquePositions,
  ]);

  if (totalDistinctRoles.size > drive.maxRolesPerApplicant) {
    return {
      ok: false,
      error: `This drive allows at most ${drive.maxRolesPerApplicant} role(s) per applicant.`,
    };
  }

  const now = new Date();
  const hasAnyLateOverride = existingApps.some(
    (a) => a.lateOverrideUntil !== null && a.lateOverrideUntil > now,
  );
  if (drive.status !== "OPEN" && !hasAnyLateOverride) {
    return { ok: false, error: "This recruitment drive is closed." };
  }
  if (drive.closesAt && drive.closesAt <= now && !hasAnyLateOverride) {
    return { ok: false, error: "The application deadline has passed." };
  }

  const posRows = await dbAdmin
    .select()
    .from(drivePositions)
    .where(
      and(
        eq(drivePositions.driveId, drive.id),
        inArray(drivePositions.id, uniquePositions),
      ),
    );

  if (posRows.length !== uniquePositions.length) {
    return { ok: false, error: "Invalid position selection." };
  }

  for (const pos of posRows) {
    const elig = checkPositionEligibility(ctx.profile, pos);
    if (!elig.eligible) {
      return {
        ok: false,
        error: `Not eligible for ${pos.title}: ${elig.reasons.join("; ")}`,
      };
    }
  }

  const [form] = await dbAdmin
    .select()
    .from(forms)
    .where(
      and(
        eq(forms.ownerType, "RECRUITMENT_DRIVE"),
        eq(forms.ownerId, drive.id),
      ),
    )
    .limit(1);

  const allFields = form
    ? await dbAdmin
        .select()
        .from(formFields)
        .where(eq(formFields.formId, form.id))
        .orderBy(asc(formFields.sortOrder))
    : [];

  const applicableFields = allFields.filter(
    (f) => f.positionId === null || uniquePositions.includes(f.positionId),
  );

  const validation = validateFormAnswers(applicableFields, input.answers);
  if (!validation.ok) {
    return {
      ok: false,
      error: "Please fix the highlighted form answers.",
      fieldErrors: validation.fieldErrors,
    };
  }

  const r1Rows = await dbAdmin
    .select({
      id: driveRounds.id,
      positionId: driveRounds.positionId,
      roundNumber: driveRounds.roundNumber,
    })
    .from(driveRounds)
    .where(inArray(driveRounds.positionId, uniquePositions))
    .orderBy(asc(driveRounds.roundNumber));

  const firstRoundByPosition = new Map<string, string>();
  for (const r of r1Rows) {
    if (!firstRoundByPosition.has(r.positionId)) {
      firstRoundByPosition.set(r.positionId, r.id);
    }
  }

  await withUserContext(ctx.effectiveUserId, async (tx) => {
    for (const pos of posRows) {
      const existing = existingByPos.get(pos.id);
      const round1Id = firstRoundByPosition.get(pos.id) ?? null;

      if (existing) {
        const editCheck = canEditApplication({
          status: existing.status,
          driveStatus: drive.status,
          closesAt: drive.closesAt,
          lateOverrideUntil: existing.lateOverrideUntil,
          currentRoundNumber: 1,
          now,
        });
        if (!editCheck.editable) {
          throw new Error(editCheck.reason ?? "Application locked.");
        }

        await tx
          .update(applications)
          .set({
            status: existing.status === "DRAFT" ? "SUBMITTED" : existing.status,
            currentRoundId: existing.currentRoundId ?? round1Id,
            answersJson: validation.sanitized,
            dpdpConsentAt: existing.dpdpConsentAt ?? now,
            submittedAt: existing.submittedAt ?? now,
            updatedAt: now,
          })
          .where(eq(applications.id, existing.id));
      } else {
        await tx.insert(applications).values({
          driveId: drive.id,
          positionId: pos.id,
          clubId: drive.clubId,
          applicantUserId: ctx.effectiveUserId,
          status: "SUBMITTED",
          currentRoundId: round1Id,
          answersJson: validation.sanitized,
          dpdpConsentAt: now,
          submittedAt: now,
        });
      }
    }
  });

  await dbAdmin.insert(notifications).values({
    userId: ctx.effectiveUserId,
    clubId: drive.clubId,
    type: "APPLICATION_SUBMITTED",
    title: `Application submitted: ${drive.title}`,
    body: `Applied for ${posRows.map((p) => p.title).join(", ")}. You can edit responses until the deadline.`,
    actionUrl: "/dashboard",
  });

  revalidatePath("/dashboard");
  revalidatePath("/club");
  return {
    ok: true,
    message: `Submitted application for ${posRows.map((p) => p.title).join(", ")}.`,
  };
}

export async function markNotificationReadAction(notificationId: string) {
  const ctx = await getAuthContext();
  if (!ctx) return;
  await withUserContext(ctx.effectiveUserId, async (tx) => {
    await tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.userId, ctx.effectiveUserId),
        ),
      );
  });
  revalidatePath("/dashboard");
}

export async function markAllNotificationsReadAction() {
  const ctx = await getAuthContext();
  if (!ctx) return;
  await withUserContext(ctx.effectiveUserId, async (tx) => {
    await tx
      .update(notifications)
      .set({ readAt: new Date() })
      .where(eq(notifications.userId, ctx.effectiveUserId));
  });
  revalidatePath("/dashboard");
}
