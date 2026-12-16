"use server";

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  applications,
  clubMembers,
  clubs,
  drivePositions,
  driveRounds,
  evaluations,
  memberRoleAssignments,
  notifications,
  profiles,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  hasPermissionAnywhere,
} from "@/lib/rbac/constants";
import {
  assertClubPermission,
  assertNotImpersonating,
  getUserClubAccess,
  isActiveDriveApplicant,
} from "@/lib/rbac/server";
import {
  isBulkDecisionMutable,
  resolveOfferAcceptancePlan,
} from "@/lib/recruitment/offers";
import { appendAuditLog } from "@/lib/security/audit";

export interface DecisionActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

export interface ContactExportResult {
  ok: boolean;
  error?: string;
  text?: string;
  count?: number;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

const bulkDecisionSchema = z.object({
  clubId: z.string().uuid(),
  clubSlug: z.string().min(1),
  driveId: z.string().uuid(),
  applicationIds: z
    .array(z.string().uuid())
    .min(1, "Select at least one application")
    .max(200, "Maximum 200 applications per bulk batch"),
  decision: z.enum(["SHORTLIST", "WAITLIST", "REJECT", "OFFER"]),
  advanceToNextRound: z.boolean().optional().default(false),
  offerExpiresAtIso: z.string().nullable().optional(),
});

const DECISION_TO_STATUS = {
  SHORTLIST: "SHORTLISTED",
  WAITLIST: "WAITLISTED",
  REJECT: "REJECTED",
  OFFER: "OFFERED",
} as const;

export async function bulkDecisionAction(input: {
  clubId: string;
  clubSlug: string;
  driveId: string;
  applicationIds: string[];
  decision: "SHORTLIST" | "WAITLIST" | "REJECT" | "OFFER";
  advanceToNextRound?: boolean;
  offerExpiresAtIso?: string | null;
}): Promise<DecisionActionResult> {
  const parsed = bulkDecisionSchema.safeParse({
    ...input,
    applicationIds: Array.from(new Set(input.applicationIds)),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid decision payload.",
    };
  }
  const data = parsed.data;

  const ctx = await getAuthContext();
  if (!ctx) {
    return { ok: false, error: "Authentication required." };
  }

  let offerExpiresAt: Date | null = null;
  if (data.decision === "OFFER" && data.offerExpiresAtIso) {
    const dt = new Date(data.offerExpiresAtIso);
    if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
      return {
        ok: false,
        error: "Offer expiry date must be valid and in the future.",
      };
    }
    offerExpiresAt = dt;
  }

  const appRows = await dbAdmin
    .select({
      application: applications,
      position: drivePositions,
      drive: recruitmentDrives,
      club: clubs,
    })
    .from(applications)
    .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
    .innerJoin(
      recruitmentDrives,
      eq(applications.driveId, recruitmentDrives.id),
    )
    .innerJoin(clubs, eq(applications.clubId, clubs.id))
    .where(
      and(
        eq(applications.clubId, data.clubId),
        eq(applications.driveId, data.driveId),
        inArray(applications.id, data.applicationIds),
      ),
    );

  if (appRows.length === 0) {
    return { ok: false, error: "No matching applications found." };
  }

  const touchedDomains = Array.from(
    new Set(appRows.map((r) => r.position.domainId)),
  );
  try {
    for (const domainId of touchedDomains) {
      await assertClubPermission(ctx, data.clubId, "decision.finalize", {
        domainId,
        driveId: data.driveId,
      });
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const mutableRows = appRows.filter((r) =>
    isBulkDecisionMutable(r.application.status),
  );
  if (mutableRows.length === 0) {
    return {
      ok: false,
      error:
        "All selected applications are in DRAFT, WITHDRAWN, or ACCEPTED status and cannot be changed.",
    };
  }

  // Build next-round map per position when Shortlist + Advance is chosen
  const roundRows =
    data.decision === "SHORTLIST" && data.advanceToNextRound
      ? await dbAdmin
          .select()
          .from(driveRounds)
          .where(eq(driveRounds.driveId, data.driveId))
      : [];
  const roundById = new Map(roundRows.map((r) => [r.id, r]));
  const roundByPosAndNum = new Map(
    roundRows.map((r) => [`${r.positionId}:${r.roundNumber}`, r]),
  );

  const nextStatus = DECISION_TO_STATUS[data.decision];
  const now = new Date();

  await dbAdmin.transaction(async (tx) => {
    for (const row of mutableRows) {
      let nextRoundId = row.application.currentRoundId;
      let nextRoundName: string | null = null;

      if (data.decision === "SHORTLIST" && data.advanceToNextRound) {
        const curRound = row.application.currentRoundId
          ? roundById.get(row.application.currentRoundId)
          : null;
        const nextNum = (curRound?.roundNumber ?? 1) + 1;
        const candidateNext = roundByPosAndNum.get(
          `${row.position.id}:${nextNum}`,
        );
        if (candidateNext) {
          nextRoundId = candidateNext.id;
          nextRoundName = `R${candidateNext.roundNumber}: ${candidateNext.name}`;
        }
      }

      await tx
        .update(applications)
        .set({
          status: nextStatus,
          currentRoundId: nextRoundId,
          offerExpiresAt: data.decision === "OFFER" ? offerExpiresAt : null,
          updatedAt: now,
        })
        .where(eq(applications.id, row.application.id));

      const notifTitle =
        data.decision === "OFFER"
          ? `Offer extended: ${row.club.name}`
          : data.decision === "SHORTLIST"
            ? `Shortlisted: ${row.club.name}`
            : data.decision === "WAITLIST"
              ? `Waitlisted: ${row.club.name}`
              : `Application update: ${row.club.name}`;

      const notifBody =
        data.decision === "OFFER"
          ? `You received an offer for ${row.position.title} (${row.drive.title}). Visit your dashboard to accept or decline.`
          : data.decision === "SHORTLIST"
            ? `You were shortlisted for ${row.position.title}${nextRoundName ? ` and moved to ${nextRoundName}` : ""}.`
            : data.decision === "WAITLIST"
              ? `Your application for ${row.position.title} has been waitlisted.`
              : `Your application for ${row.position.title} (${row.drive.title}) was not selected this cycle.`;

      await tx.insert(notifications).values({
        userId: row.application.applicantUserId,
        clubId: row.club.id,
        type: `DECISION_${nextStatus}`,
        title: notifTitle,
        body: notifBody,
        actionUrl: "/dashboard",
      });
    }
  });

  await appendAuditLog({
    clubId: data.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: `decision.bulk_${data.decision.toLowerCase()}`,
    targetType: "recruitment_drive",
    targetId: data.driveId,
    diffJson: {
      updatedCount: mutableRows.length,
      skippedCount: appRows.length - mutableRows.length,
      applicationIds: mutableRows.map((r) => r.application.id),
      advanceToNextRound: data.advanceToNextRound,
      offerExpiresAt: offerExpiresAt?.toISOString() ?? null,
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${data.clubSlug}/drives/${data.driveId}/applicants`);
  revalidatePath(`/club/${data.clubSlug}/interviews`);
  revalidatePath("/dashboard");

  const skipped = appRows.length - mutableRows.length;
  return {
    ok: true,
    message: `Updated ${mutableRows.length} application(s) to ${nextStatus}${
      skipped > 0 ? ` (${skipped} skipped)` : ""
    }.`,
  };
}

export async function reopenEvaluationAction(input: {
  clubId: string;
  clubSlug: string;
  driveId: string;
  evaluationId: string;
  reason: string;
}): Promise<DecisionActionResult> {
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5 || cleanReason.length > 500) {
    return {
      ok: false,
      error: "Reopen reason must be between 5 and 500 characters.",
    };
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  const [row] = await dbAdmin
    .select({
      evaluation: evaluations,
      application: applications,
      position: drivePositions,
    })
    .from(evaluations)
    .innerJoin(applications, eq(evaluations.applicationId, applications.id))
    .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
    .where(
      and(
        eq(evaluations.id, input.evaluationId),
        eq(evaluations.clubId, input.clubId),
      ),
    )
    .limit(1);

  if (!row || row.application.driveId !== input.driveId) {
    return { ok: false, error: "Evaluation not found in this drive." };
  }

  try {
    await assertClubPermission(ctx, input.clubId, "decision.finalize", {
      domainId: row.position.domainId,
      driveId: input.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const now = new Date();
  await dbAdmin
    .update(evaluations)
    .set({
      reopenedAt: now,
      reopenReason: cleanReason,
      reopenedBy: ctx.effectiveUserId,
      updatedAt: now,
    })
    .where(eq(evaluations.id, row.evaluation.id));

  await dbAdmin.insert(notifications).values({
    userId: row.evaluation.evaluatorUserId,
    clubId: input.clubId,
    type: "EVALUATION_REOPENED",
    title: "Scorecard reopened for revision",
    body: `A lead reopened your scorecard for ${row.position.title}: "${cleanReason}"`,
    actionUrl: `/club/${input.clubSlug}/interviews/${row.application.id}/${row.evaluation.roundId}`,
  });

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "evaluation.reopen",
    targetType: "evaluation",
    targetId: row.evaluation.id,
    diffJson: {
      applicationId: row.application.id,
      roundId: row.evaluation.roundId,
      evaluatorUserId: row.evaluation.evaluatorUserId,
      reason: cleanReason,
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/drives/${input.driveId}/applicants`);
  revalidatePath(
    `/club/${input.clubSlug}/interviews/${row.application.id}/${row.evaluation.roundId}`,
  );
  return {
    ok: true,
    message: "Scorecard reopened and evaluator notified.",
  };
}

export async function setManualTiebreakAction(input: {
  clubId: string;
  clubSlug: string;
  driveId: string;
  applicationId: string;
  rank: number | null;
}): Promise<DecisionActionResult> {
  if (
    input.rank !== null &&
    (!Number.isInteger(input.rank) || input.rank < 1 || input.rank > 999)
  ) {
    return {
      ok: false,
      error: "Manual tie-break rank must be an integer between 1 and 999.",
    };
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  const [row] = await dbAdmin
    .select({
      application: applications,
      position: drivePositions,
    })
    .from(applications)
    .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
    .where(
      and(
        eq(applications.id, input.applicationId),
        eq(applications.clubId, input.clubId),
        eq(applications.driveId, input.driveId),
      ),
    )
    .limit(1);

  if (!row) return { ok: false, error: "Application not found." };

  try {
    await assertClubPermission(ctx, input.clubId, "decision.finalize", {
      domainId: row.position.domainId,
      driveId: input.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  await dbAdmin
    .update(applications)
    .set({
      manualTiebreakRank: input.rank,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, row.application.id));

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "decision.tiebreak",
    targetType: "application",
    targetId: row.application.id,
    diffJson: {
      previousRank: row.application.manualTiebreakRank,
      newRank: input.rank,
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/drives/${input.driveId}/applicants`);
  return { ok: true, message: "Tie-break rank saved." };
}

export async function respondToOfferAction(input: {
  applicationId: string;
  response: "ACCEPT" | "DECLINE";
}): Promise<DecisionActionResult> {
  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Responding to an offer");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [initialRow] = await dbAdmin
    .select({
      application: applications,
      position: drivePositions,
      drive: recruitmentDrives,
      club: clubs,
    })
    .from(applications)
    .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
    .innerJoin(
      recruitmentDrives,
      eq(applications.driveId, recruitmentDrives.id),
    )
    .innerJoin(clubs, eq(applications.clubId, clubs.id))
    .where(eq(applications.id, input.applicationId))
    .limit(1);

  if (!initialRow) {
    return { ok: false, error: "Application not found." };
  }
  if (initialRow.application.applicantUserId !== ctx.effectiveUserId) {
    return {
      ok: false,
      error: "Only the applicant can respond to this offer.",
    };
  }

  const now = new Date();
  const txResult = await dbAdmin.transaction(async (tx) => {
    // Lock all applications for this candidate inside this drive atomically
    await tx.execute(
      sql`select id from public.applications where drive_id = ${initialRow.drive.id} and applicant_user_id = ${ctx.effectiveUserId} for update`,
    );

    const lockedDriveApps = await tx
      .select({
        id: applications.id,
        status: applications.status,
        offerExpiresAt: applications.offerExpiresAt,
      })
      .from(applications)
      .where(
        and(
          eq(applications.driveId, initialRow.drive.id),
          eq(applications.applicantUserId, ctx.effectiveUserId),
        ),
      );

    const lockedTarget = lockedDriveApps.find(
      (a) => a.id === initialRow.application.id,
    );
    if (!lockedTarget) {
      return { ok: false as const, error: "Application not found." };
    }

    if (input.response === "DECLINE") {
      if (lockedTarget.status !== "OFFERED") {
        return {
          ok: false as const,
          error: `Cannot decline application in status "${lockedTarget.status}".`,
        };
      }

      await tx
        .update(applications)
        .set({ status: "DECLINED", updatedAt: now })
        .where(eq(applications.id, lockedTarget.id));

      return { ok: true as const, autoDeclinedIds: [] as string[] };
    }

    const plan = resolveOfferAcceptancePlan({
      targetApp: lockedTarget,
      siblingDriveOffers: lockedDriveApps,
      dualRoleOfferPolicy: initialRow.drive.dualRoleOfferPolicy,
      now,
    });
    if (!plan.ok) {
      return { ok: false as const, error: plan.error ?? "Offer invalid." };
    }

    await tx
      .update(applications)
      .set({ status: "ACCEPTED", updatedAt: now })
      .where(eq(applications.id, lockedTarget.id));

    if (plan.siblingOfferIdsToAutoDecline.length > 0) {
      await tx
        .update(applications)
        .set({ status: "DECLINED", updatedAt: now })
        .where(inArray(applications.id, plan.siblingOfferIdsToAutoDecline));
    }

    const [member] = await tx
      .insert(clubMembers)
      .values({
        clubId: initialRow.club.id,
        userId: ctx.effectiveUserId,
        primaryDomainId: initialRow.position.domainId,
        status: "ACTIVE",
      })
      .onConflictDoUpdate({
        target: [clubMembers.clubId, clubMembers.userId],
        set: {
          status: "ACTIVE",
          primaryDomainId: initialRow.position.domainId,
          updatedAt: now,
        },
      })
      .returning({ id: clubMembers.id });

    await tx
      .insert(memberRoleAssignments)
      .values({
        clubMemberId: member.id,
        clubRoleId: initialRow.position.targetRoleId,
        scopeDomainId: initialRow.position.domainId,
        assignedBy: null,
      })
      .onConflictDoNothing();

    await tx.insert(notifications).values({
      userId: ctx.effectiveUserId,
      clubId: initialRow.club.id,
      type: "CLUB_ONBOARDED",
      title: `Welcome to ${initialRow.club.name}!`,
      body: `You accepted the offer for ${initialRow.position.title} and are now an active club member.`,
      actionUrl: `/club/${initialRow.club.slug}/overview`,
    });

    return {
      ok: true as const,
      autoDeclinedIds: plan.siblingOfferIdsToAutoDecline,
    };
  });

  if (!txResult.ok) {
    return { ok: false, error: txResult.error };
  }

  await appendAuditLog({
    clubId: initialRow.club.id,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action:
      input.response === "ACCEPT"
        ? "offer.accept_convert_member"
        : "offer.decline",
    targetType: "application",
    targetId: initialRow.application.id,
    diffJson: {
      driveId: initialRow.drive.id,
      positionId: initialRow.position.id,
      targetRoleId: initialRow.position.targetRoleId,
      autoDeclinedIds: txResult.autoDeclinedIds,
    },
    ip: await clientIp(),
  });

  revalidatePath("/dashboard");
  revalidatePath(`/club/${initialRow.club.slug}/members`);
  revalidatePath(`/club/${initialRow.club.slug}/overview`);
  revalidatePath(
    `/club/${initialRow.club.slug}/drives/${initialRow.drive.id}/applicants`,
  );

  return {
    ok: true,
    message:
      input.response === "ACCEPT"
        ? `Offer accepted! You are now a member of ${initialRow.club.name}.`
        : "Offer declined.",
  };
}

export async function exportContactsForClipboardAction(input: {
  clubId: string;
  driveId: string;
  positionId?: string;
  status?: string;
  mode: "EMAILS" | "PHONES";
}): Promise<ContactExportResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  if (await isActiveDriveApplicant(ctx.effectiveUserId, input.driveId)) {
    return {
      ok: false,
      error: "Blocked by active-applicant Conflict of Interest isolation.",
    };
  }

  const access = await getUserClubAccess(ctx.effectiveUserId, input.clubId);
  if (!access || !hasPermissionAnywhere(access, "applicant.export")) {
    return {
      ok: false,
      error: "Missing applicant.export permission.",
    };
  }

  const positions = await dbAdmin
    .select({ id: drivePositions.id, domainId: drivePositions.domainId })
    .from(drivePositions)
    .where(
      and(
        eq(drivePositions.clubId, input.clubId),
        eq(drivePositions.driveId, input.driveId),
      ),
    );

  const permittedPositionIds = positions
    .filter((p) =>
      hasEffectivePermission(access, "applicant.export", p.domainId),
    )
    .map((p) => p.id);

  if (permittedPositionIds.length === 0) {
    return { ok: false, error: "No permitted domain positions to export." };
  }

  const rows = await dbAdmin
    .select({
      email: profiles.email,
      phone: profiles.phone,
      positionId: applications.positionId,
      status: applications.status,
    })
    .from(applications)
    .innerJoin(profiles, eq(applications.applicantUserId, profiles.id))
    .where(
      and(
        eq(applications.clubId, input.clubId),
        eq(applications.driveId, input.driveId),
        inArray(applications.positionId, permittedPositionIds),
        ne(applications.status, "DRAFT"),
      ),
    );

  const filtered = rows.filter((r) => {
    if (input.positionId && input.positionId !== "ALL") {
      if (r.positionId !== input.positionId) return false;
    }
    if (input.status && input.status !== "ALL") {
      if (r.status !== input.status) return false;
    } else if (r.status === "WITHDRAWN") {
      return false;
    }
    return true;
  });

  const values = Array.from(
    new Set(
      filtered
        .map((r) => (input.mode === "EMAILS" ? r.email : r.phone))
        .filter((v): v is string => Boolean(v && v.trim().length > 0))
        .map((v) => v.trim()),
    ),
  );

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "applicant.copy_contacts",
    targetType: "recruitment_drive",
    targetId: input.driveId,
    diffJson: {
      mode: input.mode,
      count: values.length,
      positionId: input.positionId ?? "ALL",
      status: input.status ?? "ALL",
    },
    ip: await clientIp(),
  });

  return {
    ok: true,
    text: values.join(input.mode === "EMAILS" ? ", " : "\n"),
    count: values.length,
  };
}
