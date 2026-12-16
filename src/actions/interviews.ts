"use server";

import { and, eq, inArray, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  applications,
  clubMembers,
  clubRolePermissions,
  clubs,
  drivePositions,
  driveRounds,
  drawnQuestionSets,
  evaluations,
  evaluatorCoiFlags,
  interviewSlots,
  memberRoleAssignments,
  notifications,
  questionBankItems,
  recruitmentDrives,
  roundEvaluators,
  type DrawnQuestionSnapshotItem,
} from "@/db/schema";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import {
  AuthorizationError,
  getUserClubAccess,
  isActiveDriveApplicant,
} from "@/lib/rbac/server";
import {
  generateJitsiRoomUrl,
  parseSlotConflictError,
} from "@/lib/recruitment/jitsi";
import {
  computeDrawSeed,
  drawQuestionSetDeterministic,
} from "@/lib/recruitment/question-draw";
import { appendAuditLog } from "@/lib/security/audit";
import { httpsUrlSchema } from "@/lib/security/validators";

export interface InterviewActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  drawnSet?: {
    id: string;
    drawVersion: number;
    seed: string;
    shortageWarning: string | null;
    questionsSnapshotJson: DrawnQuestionSnapshotItem[];
    regenerateReason: string | null;
    createdAt: string;
  };
  slotId?: string;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

/**
 * Verify caller is permitted to evaluate/manage `applicationId` in `roundId`,
 * enforcing drive-level COI, self-evaluation ban, and individual COI recusal.
 */
async function assertCanEvaluateCandidate(
  ctx: AuthContext | null,
  applicationId: string,
  roundId: string,
) {
  if (!ctx) {
    throw new AuthorizationError("Authentication required.");
  }

  const [row] = await dbAdmin
    .select({
      application: applications,
      position: drivePositions,
      round: driveRounds,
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
    .innerJoin(driveRounds, eq(driveRounds.id, roundId))
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!row) {
    throw new AuthorizationError("Application or round not found.");
  }

  if (
    row.round.driveId !== row.application.driveId ||
    row.round.positionId !== row.application.positionId
  ) {
    throw new AuthorizationError(
      "Round does not belong to this application's position.",
    );
  }

  if (row.application.applicantUserId === ctx.effectiveUserId) {
    throw new AuthorizationError("You cannot evaluate your own application.");
  }

  if (
    await isActiveDriveApplicant(ctx.effectiveUserId, row.application.driveId)
  ) {
    throw new AuthorizationError(
      "Evaluator access is blocked while you have an active application in this drive.",
    );
  }

  const [coi] = await dbAdmin
    .select({ id: evaluatorCoiFlags.id })
    .from(evaluatorCoiFlags)
    .where(
      and(
        eq(evaluatorCoiFlags.applicationId, applicationId),
        eq(evaluatorCoiFlags.evaluatorUserId, ctx.effectiveUserId),
      ),
    )
    .limit(1);

  if (coi) {
    throw new AuthorizationError(
      "You flagged a Conflict of Interest for this candidate and are recused.",
    );
  }

  const access = await getUserClubAccess(
    ctx.effectiveUserId,
    row.application.clubId,
  );
  if (!access) {
    throw new AuthorizationError("Active club membership required.");
  }

  const [assigned] = await dbAdmin
    .select({ roundId: roundEvaluators.roundId })
    .from(roundEvaluators)
    .where(
      and(
        eq(roundEvaluators.roundId, roundId),
        eq(roundEvaluators.userId, ctx.effectiveUserId),
      ),
    )
    .limit(1);

  const isAssignedEvaluator =
    Boolean(assigned) &&
    hasEffectivePermission(
      access,
      "interview.evaluate",
      row.position.domainId,
    );
  const canLeadDomain =
    hasEffectivePermission(
      access,
      "decision.finalize",
      row.position.domainId,
    ) ||
    hasEffectivePermission(
      access,
      "interview.schedule.all",
      row.position.domainId,
    );

  if (!isAssignedEvaluator && !canLeadDomain) {
    throw new AuthorizationError(
      "You are not assigned as an evaluator for this round.",
    );
  }

  return { ...row, access };
}

function serializeDrawnSet(row: typeof drawnQuestionSets.$inferSelect) {
  return {
    id: row.id,
    drawVersion: row.drawVersion,
    seed: row.seed,
    shortageWarning: row.shortageWarning,
    questionsSnapshotJson: row.questionsSnapshotJson,
    regenerateReason: row.regenerateReason,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function drawQuestionSetAction(input: {
  clubSlug: string;
  applicationId: string;
  roundId: string;
}): Promise<InterviewActionResult> {
  const ctx = await getAuthContext();
  let evaluated;
  try {
    evaluated = await assertCanEvaluateCandidate(
      ctx,
      input.applicationId,
      input.roundId,
    );
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [existing] = await dbAdmin
    .select()
    .from(drawnQuestionSets)
    .where(
      and(
        eq(drawnQuestionSets.applicationId, evaluated.application.id),
        eq(drawnQuestionSets.roundId, evaluated.round.id),
        eq(drawnQuestionSets.isActive, true),
      ),
    )
    .limit(1);

  if (existing) {
    return { ok: true, drawnSet: serializeDrawnSet(existing) };
  }

  const bankItems = await dbAdmin
    .select({
      id: questionBankItems.id,
      prompt: questionBankItems.prompt,
      referenceAnswer: questionBankItems.referenceAnswer,
      difficulty: questionBankItems.difficulty,
      tags: questionBankItems.tags,
      isActive: questionBankItems.isActive,
    })
    .from(questionBankItems)
    .where(
      and(
        eq(questionBankItems.clubId, evaluated.application.clubId),
        eq(questionBankItems.domainId, evaluated.position.domainId),
        eq(questionBankItems.isActive, true),
      ),
    );

  const recipe = evaluated.round.questionRecipeJson ?? {
    easy: 2,
    medium: 2,
    hard: 1,
    tags: [],
  };
  const drawVersion = 1;
  const seed = computeDrawSeed(
    evaluated.application.id,
    evaluated.round.id,
    drawVersion,
  );

  const drawn = drawQuestionSetDeterministic(
    bankItems.map((b) => ({
      ...b,
      difficulty: b.difficulty as "EASY" | "MEDIUM" | "HARD",
    })),
    recipe,
    seed,
  );

  try {
    const [created] = await dbAdmin
      .insert(drawnQuestionSets)
      .values({
        clubId: evaluated.application.clubId,
        applicationId: evaluated.application.id,
        roundId: evaluated.round.id,
        drawVersion,
        seed,
        isActive: true,
        shortageWarning: drawn.shortageWarning,
        questionsSnapshotJson: drawn.items,
        drawnBy: ctx!.effectiveUserId,
      })
      .returning();

    revalidatePath(
      `/club/${input.clubSlug}/interviews/${evaluated.application.id}/${evaluated.round.id}`,
    );
    return { ok: true, drawnSet: serializeDrawnSet(created) };
  } catch (err) {
    // Handle concurrent draw race condition cleanly by returning the active row
    const code = (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      const [winner] = await dbAdmin
        .select()
        .from(drawnQuestionSets)
        .where(
          and(
            eq(drawnQuestionSets.applicationId, evaluated.application.id),
            eq(drawnQuestionSets.roundId, evaluated.round.id),
            eq(drawnQuestionSets.isActive, true),
          ),
        )
        .limit(1);
      if (winner) {
        return { ok: true, drawnSet: serializeDrawnSet(winner) };
      }
    }
    return { ok: false, error: "Failed to draw question set." };
  }
}

export async function regenerateQuestionSetAction(input: {
  clubSlug: string;
  applicationId: string;
  roundId: string;
  reason: string;
}): Promise<InterviewActionResult> {
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5 || cleanReason.length > 500) {
    return {
      ok: false,
      error: "Regeneration reason must be between 5 and 500 characters.",
    };
  }

  const ctx = await getAuthContext();
  let evaluated;
  try {
    evaluated = await assertCanEvaluateCandidate(
      ctx,
      input.applicationId,
      input.roundId,
    );
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const bankItems = await dbAdmin
    .select({
      id: questionBankItems.id,
      prompt: questionBankItems.prompt,
      referenceAnswer: questionBankItems.referenceAnswer,
      difficulty: questionBankItems.difficulty,
      tags: questionBankItems.tags,
      isActive: questionBankItems.isActive,
    })
    .from(questionBankItems)
    .where(
      and(
        eq(questionBankItems.clubId, evaluated.application.clubId),
        eq(questionBankItems.domainId, evaluated.position.domainId),
        eq(questionBankItems.isActive, true),
      ),
    );

  const recipe = evaluated.round.questionRecipeJson ?? {
    easy: 2,
    medium: 2,
    hard: 1,
    tags: [],
  };

  const created = await dbAdmin.transaction(async (tx) => {
    const [agg] = await tx
      .select({ maxVersion: max(drawnQuestionSets.drawVersion) })
      .from(drawnQuestionSets)
      .where(
        and(
          eq(drawnQuestionSets.applicationId, evaluated.application.id),
          eq(drawnQuestionSets.roundId, evaluated.round.id),
        ),
      );

    const nextVersion = Number(agg?.maxVersion ?? 0) + 1;
    const seed = computeDrawSeed(
      evaluated.application.id,
      evaluated.round.id,
      nextVersion,
    );
    const drawn = drawQuestionSetDeterministic(
      bankItems.map((b) => ({
        ...b,
        difficulty: b.difficulty as "EASY" | "MEDIUM" | "HARD",
      })),
      recipe,
      seed,
    );

    await tx
      .update(drawnQuestionSets)
      .set({ isActive: false })
      .where(
        and(
          eq(drawnQuestionSets.applicationId, evaluated.application.id),
          eq(drawnQuestionSets.roundId, evaluated.round.id),
          eq(drawnQuestionSets.isActive, true),
        ),
      );

    const [inserted] = await tx
      .insert(drawnQuestionSets)
      .values({
        clubId: evaluated.application.clubId,
        applicationId: evaluated.application.id,
        roundId: evaluated.round.id,
        drawVersion: nextVersion,
        seed,
        isActive: true,
        shortageWarning: drawn.shortageWarning,
        questionsSnapshotJson: drawn.items,
        drawnBy: ctx!.effectiveUserId,
        regenerateReason: cleanReason,
      })
      .returning();

    return inserted;
  });

  await appendAuditLog({
    clubId: evaluated.application.clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "question_set.regenerate",
    targetType: "drawn_question_set",
    targetId: created.id,
    diffJson: {
      applicationId: evaluated.application.id,
      roundId: evaluated.round.id,
      drawVersion: created.drawVersion,
      reason: cleanReason,
    },
    ip: await clientIp(),
  });

  revalidatePath(
    `/club/${input.clubSlug}/interviews/${evaluated.application.id}/${evaluated.round.id}`,
  );
  return {
    ok: true,
    drawnSet: serializeDrawnSet(created),
    message: `Regenerated question set (v${created.drawVersion}).`,
  };
}

const slotInputSchema = z.object({
  clubSlug: z.string().min(1),
  applicationId: z.string().uuid(),
  roundId: z.string().uuid(),
  interviewerUserId: z.string().uuid().optional(),
  mode: z.enum(["ONLINE", "OFFLINE"]),
  startsAtIso: z.string().min(1),
  durationMinutes: z.coerce.number().int().min(5).max(240),
  venueRoom: z.string().trim().max(160).optional().default(""),
  meetingUrl: z.string().trim().max(500).optional().default(""),
  useJitsi: z.boolean().optional().default(false),
  rescheduleReason: z.string().trim().max(500).optional().default(""),
});

export async function allotInterviewSlotAction(input: {
  clubSlug: string;
  applicationId: string;
  roundId: string;
  interviewerUserId?: string;
  mode: "ONLINE" | "OFFLINE";
  startsAtIso: string;
  durationMinutes: number;
  venueRoom?: string;
  meetingUrl?: string;
  useJitsi?: boolean;
  rescheduleReason?: string;
}): Promise<InterviewActionResult> {
  const parsed = slotInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid interview slot input.",
    };
  }
  const data = parsed.data;

  const startsAt = new Date(data.startsAtIso);
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, error: "Invalid start date/time." };
  }
  const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);

  const ctx = await getAuthContext();
  let evaluated;
  try {
    evaluated = await assertCanEvaluateCandidate(
      ctx,
      data.applicationId,
      data.roundId,
    );
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const targetInterviewerId = data.interviewerUserId || ctx!.effectiveUserId;
  const canScheduleAll = hasEffectivePermission(
    evaluated.access,
    "interview.schedule.all",
    evaluated.position.domainId,
  );
  const canScheduleSelf = hasEffectivePermission(
    evaluated.access,
    "interview.schedule.assigned",
    evaluated.position.domainId,
  );

  if (targetInterviewerId !== ctx!.effectiveUserId) {
    if (!canScheduleAll) {
      return {
        ok: false,
        error:
          "You need permission to schedule interviews for other panelists.",
      };
    }
    if (targetInterviewerId === evaluated.application.applicantUserId) {
      return {
        ok: false,
        error: "Applicant cannot be assigned as their own interviewer.",
      };
    }
    const targetAccess = await getUserClubAccess(
      targetInterviewerId,
      evaluated.application.clubId,
    );
    if (!targetAccess) {
      return {
        ok: false,
        error: "Selected interviewer is not an active member of this club.",
      };
    }
    if (
      await isActiveDriveApplicant(
        targetInterviewerId,
        evaluated.application.driveId,
      )
    ) {
      return {
        ok: false,
        error:
          "Selected interviewer has an active application in this drive (COI).",
      };
    }
    const [targetCoi] = await dbAdmin
      .select({ id: evaluatorCoiFlags.id })
      .from(evaluatorCoiFlags)
      .where(
        and(
          eq(evaluatorCoiFlags.applicationId, evaluated.application.id),
          eq(evaluatorCoiFlags.evaluatorUserId, targetInterviewerId),
        ),
      )
      .limit(1);
    if (targetCoi) {
      return {
        ok: false,
        error:
          "Selected interviewer flagged a Conflict of Interest for this candidate.",
      };
    }
  } else if (!canScheduleSelf && !canScheduleAll) {
    return {
      ok: false,
      error: "Missing permission to allot interview slots.",
    };
  }

  let finalMeetingUrl: string | null = null;
  let finalVenueRoom: string | null = null;
  let isJitsi = false;

  if (data.mode === "ONLINE") {
    if (data.useJitsi) {
      finalMeetingUrl = generateJitsiRoomUrl(evaluated.club.slug);
      isJitsi = true;
    } else {
      const urlCheck = httpsUrlSchema.safeParse(data.meetingUrl);
      if (!urlCheck.success) {
        return {
          ok: false,
          error:
            "Provide a valid https:// meeting URL or click Generate Jitsi Room.",
        };
      }
      finalMeetingUrl = urlCheck.data;
    }
  } else {
    if (data.venueRoom.trim().length < 2) {
      return {
        ok: false,
        error: "Venue / room name is required for offline interviews.",
      };
    }
    finalVenueRoom = data.venueRoom.trim();
  }

  try {
    const created = await dbAdmin.transaction(async (tx) => {
      await tx
        .update(interviewSlots)
        .set({ status: "CANCELLED", updatedAt: new Date() })
        .where(
          and(
            eq(interviewSlots.applicationId, evaluated.application.id),
            eq(interviewSlots.roundId, evaluated.round.id),
            inArray(interviewSlots.status, [
              "SCHEDULED",
              "RESCHEDULE_REQUESTED",
            ]),
          ),
        );

      const [inserted] = await tx
        .insert(interviewSlots)
        .values({
          clubId: evaluated.application.clubId,
          applicationId: evaluated.application.id,
          roundId: evaluated.round.id,
          applicantUserId: evaluated.application.applicantUserId,
          interviewerUserId: targetInterviewerId,
          mode: data.mode,
          startsAt,
          endsAt,
          venueRoom: finalVenueRoom,
          meetingUrl: finalMeetingUrl,
          isJitsi,
          status: "SCHEDULED",
          rescheduleReason: data.rescheduleReason || null,
        })
        .returning({ id: interviewSlots.id });

      return inserted;
    });

    await dbAdmin.insert(notifications).values({
      userId: evaluated.application.applicantUserId,
      clubId: evaluated.application.clubId,
      type: "INTERVIEW_SLOT_ALLOTTED",
      title: `Interview scheduled: ${evaluated.club.name}`,
      body: `${evaluated.position.title} (${evaluated.round.name}) on ${startsAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST.`,
      actionUrl: "/dashboard",
    });

    revalidatePath(`/club/${data.clubSlug}/interviews`);
    revalidatePath(
      `/club/${data.clubSlug}/interviews/${evaluated.application.id}/${evaluated.round.id}`,
    );
    revalidatePath("/dashboard");

    return {
      ok: true,
      slotId: created.id,
      message: "Interview slot scheduled.",
    };
  } catch (err) {
    const conflict = parseSlotConflictError(err);
    if (conflict) {
      return { ok: false, error: conflict };
    }
    return { ok: false, error: "Failed to schedule interview slot." };
  }
}

export async function requestSlotRescheduleAction(input: {
  slotId: string;
  reason: string;
}): Promise<InterviewActionResult> {
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5 || cleanReason.length > 500) {
    return {
      ok: false,
      error: "Please enter a reason between 5 and 500 characters.",
    };
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return { ok: false, error: "Authentication required." };
  }

  const [row] = await dbAdmin
    .select({
      slot: interviewSlots,
      clubSlug: clubs.slug,
      clubName: clubs.name,
      roundName: driveRounds.name,
    })
    .from(interviewSlots)
    .innerJoin(clubs, eq(interviewSlots.clubId, clubs.id))
    .innerJoin(driveRounds, eq(interviewSlots.roundId, driveRounds.id))
    .where(eq(interviewSlots.id, input.slotId))
    .limit(1);

  if (!row) {
    return { ok: false, error: "Interview slot not found." };
  }
  if (row.slot.applicantUserId !== ctx.effectiveUserId) {
    return { ok: false, error: "Only the candidate can request a reschedule." };
  }
  if (row.slot.status !== "SCHEDULED") {
    return {
      ok: false,
      error: "Only an active scheduled slot can be marked for reschedule.",
    };
  }

  await dbAdmin
    .update(interviewSlots)
    .set({
      status: "RESCHEDULE_REQUESTED",
      rescheduleReason: cleanReason,
      updatedAt: new Date(),
    })
    .where(eq(interviewSlots.id, row.slot.id));

  await dbAdmin.insert(notifications).values({
    userId: row.slot.interviewerUserId,
    clubId: row.slot.clubId,
    type: "SLOT_RESCHEDULE_REQUESTED",
    title: `Reschedule requested (${row.roundName})`,
    body: `Candidate requested a new slot: "${cleanReason}"`,
    actionUrl: `/club/${row.clubSlug}/interviews`,
  });

  revalidatePath("/dashboard");
  revalidatePath(`/club/${row.clubSlug}/interviews`);
  return {
    ok: true,
    message: "Reschedule request sent to your interviewer.",
  };
}

const evaluationInputSchema = z.object({
  clubSlug: z.string().min(1),
  applicationId: z.string().uuid(),
  roundId: z.string().uuid(),
  overallScore: z.coerce.number().int().min(1).max(10),
  verdict: z.enum(["PASS", "FAIL"]),
  questionNotes: z
    .record(
      z.string(),
      z.object({
        score: z.coerce.number().int().min(0).max(10).optional(),
        note: z.string().max(1000).optional(),
      }),
    )
    .default({}),
  privateComments: z.string().trim().max(4000).optional().default(""),
});

export async function submitEvaluationAction(input: {
  clubSlug: string;
  applicationId: string;
  roundId: string;
  overallScore: number;
  verdict: "PASS" | "FAIL";
  questionNotes: Record<string, { score?: number; note?: string }>;
  privateComments?: string;
}): Promise<InterviewActionResult> {
  const parsed = evaluationInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid evaluation input.",
    };
  }
  const data = parsed.data;

  const ctx = await getAuthContext();
  let evaluated;
  try {
    evaluated = await assertCanEvaluateCandidate(
      ctx,
      data.applicationId,
      data.roundId,
    );
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [existing] = await dbAdmin
    .select()
    .from(evaluations)
    .where(
      and(
        eq(evaluations.applicationId, evaluated.application.id),
        eq(evaluations.roundId, evaluated.round.id),
        eq(evaluations.evaluatorUserId, ctx!.effectiveUserId),
      ),
    )
    .limit(1);

  if (
    existing?.submittedAt &&
    (!existing.reopenedAt || existing.submittedAt > existing.reopenedAt)
  ) {
    return {
      ok: false,
      error:
        "Your evaluation is already submitted and locked. Ask a Domain Lead or Head to reopen it if changes are needed.",
    };
  }

  const now = new Date();
  await dbAdmin.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(evaluations)
        .set({
          overallScore: data.overallScore,
          verdict: data.verdict,
          questionNotesJson: data.questionNotes,
          privateComments: data.privateComments || null,
          submittedAt: now,
          updatedAt: now,
        })
        .where(eq(evaluations.id, existing.id));
    } else {
      await tx.insert(evaluations).values({
        clubId: evaluated.application.clubId,
        applicationId: evaluated.application.id,
        roundId: evaluated.round.id,
        evaluatorUserId: ctx!.effectiveUserId,
        overallScore: data.overallScore,
        verdict: data.verdict,
        questionNotesJson: data.questionNotes,
        privateComments: data.privateComments || null,
        submittedAt: now,
      });
    }

    await tx
      .update(interviewSlots)
      .set({ status: "COMPLETED", updatedAt: now })
      .where(
        and(
          eq(interviewSlots.applicationId, evaluated.application.id),
          eq(interviewSlots.roundId, evaluated.round.id),
          eq(interviewSlots.interviewerUserId, ctx!.effectiveUserId),
          inArray(interviewSlots.status, ["SCHEDULED", "RESCHEDULE_REQUESTED"]),
        ),
      );
  });

  revalidatePath(`/club/${data.clubSlug}/interviews`);
  revalidatePath(
    `/club/${data.clubSlug}/interviews/${evaluated.application.id}/${evaluated.round.id}`,
  );
  return {
    ok: true,
    message: "Evaluation submitted and locked.",
  };
}

export async function flagConflictOfInterestAction(input: {
  clubSlug: string;
  applicationId: string;
  roundId: string;
  reason: string;
}): Promise<InterviewActionResult> {
  const cleanReason = input.reason.trim();
  if (cleanReason.length < 5 || cleanReason.length > 500) {
    return {
      ok: false,
      error: "COI reason must be between 5 and 500 characters.",
    };
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return { ok: false, error: "Authentication required." };
  }

  const [row] = await dbAdmin
    .select({
      application: applications,
      position: drivePositions,
      round: driveRounds,
      club: clubs,
    })
    .from(applications)
    .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
    .innerJoin(clubs, eq(applications.clubId, clubs.id))
    .innerJoin(driveRounds, eq(driveRounds.id, input.roundId))
    .where(eq(applications.id, input.applicationId))
    .limit(1);

  if (!row) {
    return { ok: false, error: "Application or round not found." };
  }

  const access = await getUserClubAccess(
    ctx.effectiveUserId,
    row.application.clubId,
  );
  if (!access) {
    return { ok: false, error: "Active club membership required." };
  }

  await dbAdmin.transaction(async (tx) => {
    await tx
      .insert(evaluatorCoiFlags)
      .values({
        clubId: row.application.clubId,
        applicationId: row.application.id,
        evaluatorUserId: ctx.effectiveUserId,
        reason: cleanReason,
      })
      .onConflictDoNothing({
        target: [
          evaluatorCoiFlags.applicationId,
          evaluatorCoiFlags.evaluatorUserId,
        ],
      });

    await tx
      .update(interviewSlots)
      .set({
        status: "CANCELLED",
        rescheduleReason: "Evaluator COI recusal",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(interviewSlots.applicationId, row.application.id),
          eq(interviewSlots.interviewerUserId, ctx.effectiveUserId),
          inArray(interviewSlots.status, ["SCHEDULED", "RESCHEDULE_REQUESTED"]),
        ),
      );
  });

  await appendAuditLog({
    clubId: row.application.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "evaluation.coi_flag",
    targetType: "application",
    targetId: row.application.id,
    diffJson: { roundId: row.round.id, reason: cleanReason },
    ip: await clientIp(),
  });

  // Notify Domain Leads / Heads (decision.finalize holders) to reassign panelist
  const leadRows = await dbAdmin
    .select({
      userId: clubMembers.userId,
      scopeDomainId: memberRoleAssignments.scopeDomainId,
    })
    .from(clubMembers)
    .innerJoin(
      memberRoleAssignments,
      eq(memberRoleAssignments.clubMemberId, clubMembers.id),
    )
    .innerJoin(
      clubRolePermissions,
      eq(clubRolePermissions.roleId, memberRoleAssignments.clubRoleId),
    )
    .where(
      and(
        eq(clubMembers.clubId, row.application.clubId),
        eq(clubMembers.status, "ACTIVE"),
        eq(clubRolePermissions.permissionKey, "decision.finalize"),
      ),
    );

  const notifyIds = Array.from(
    new Set(
      leadRows
        .filter(
          (l) =>
            l.scopeDomainId === null ||
            l.scopeDomainId === row.position.domainId,
        )
        .map((l) => l.userId)
        .filter((uid) => uid !== ctx.effectiveUserId),
    ),
  );

  if (notifyIds.length > 0) {
    await dbAdmin.insert(notifications).values(
      notifyIds.map((userId) => ({
        userId,
        clubId: row.application.clubId,
        type: "COI_RECUSAL",
        title: `Panelist COI recusal in ${row.club.name}`,
        body: `An evaluator recused themselves from ${row.position.title} (${row.round.name}): "${cleanReason}". Reassignment may be needed.`,
        actionUrl: `/club/${input.clubSlug}/interviews`,
      })),
    );
  }

  revalidatePath(`/club/${input.clubSlug}/interviews`);
  revalidatePath(
    `/club/${input.clubSlug}/interviews/${row.application.id}/${row.round.id}`,
  );
  return {
    ok: true,
    message: "Conflict of Interest flagged. You have been recused from this candidate.",
  };
}
