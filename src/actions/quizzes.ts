"use server";

import { and, asc, count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  applications,
  clubs,
  drivePositions,
  driveRounds,
  notifications,
  quizAttempts,
  quizQuestions,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  assertClubPermission,
  assertNotImpersonating,
} from "@/lib/rbac/server";
import { computeDrawSeed } from "@/lib/recruitment/question-draw";
import {
  buildDeterministicQuizPlan,
  gradeQuizAttempt,
  isAttemptExpired,
} from "@/lib/recruitment/quiz";
import { appendAuditLog } from "@/lib/security/audit";
import { generateUuidV7 } from "@/lib/utils/uuidv7";

export interface QuizActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  autoScore?: number;
  maxScore?: number;
  status?: string;
}

const quizQuestionInputSchema = z.object({
  prompt: z.string().trim().min(3, "Prompt min 3 chars").max(2000),
  options: z
    .array(z.string().trim().min(1, "Option cannot be empty").max(400))
    .min(2, "At least 2 options required")
    .max(6, "Max 6 options"),
  correctOptionIndex: z.coerce.number().int().min(0),
  points: z.coerce.number().int().min(1).max(20).default(1),
});

const saveQuizSchema = z.object({
  clubId: z.string().uuid(),
  clubSlug: z.string().min(1),
  driveId: z.string().uuid(),
  roundId: z.string().uuid(),
  durationMinutes: z.coerce.number().int().min(0).max(180),
  questions: z.array(quizQuestionInputSchema).max(100),
});

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

export async function saveRoundQuizAction(input: {
  clubId: string;
  clubSlug: string;
  driveId: string;
  roundId: string;
  durationMinutes: number;
  questions: Array<{
    prompt: string;
    options: string[];
    correctOptionIndex: number;
    points: number;
  }>;
}): Promise<QuizActionResult> {
  const parsed = saveQuizSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid quiz configuration.",
    };
  }
  const data = parsed.data;

  for (let i = 0; i < data.questions.length; i += 1) {
    const q = data.questions[i];
    if (q.correctOptionIndex >= q.options.length) {
      return {
        ok: false,
        error: `Question #${i + 1}: correct option index is out of range.`,
      };
    }
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  const [roundRow] = await dbAdmin
    .select({
      round: driveRounds,
      domainId: drivePositions.domainId,
    })
    .from(driveRounds)
    .innerJoin(drivePositions, eq(driveRounds.positionId, drivePositions.id))
    .where(
      and(
        eq(driveRounds.id, data.roundId),
        eq(driveRounds.driveId, data.driveId),
        eq(driveRounds.clubId, data.clubId),
      ),
    )
    .limit(1);

  if (!roundRow) return { ok: false, error: "Round not found." };

  try {
    await assertClubPermission(ctx, data.clubId, "drive.manage", {
      domainId: roundRow.domainId,
      driveId: data.driveId,
    });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [attemptCountRow] = await dbAdmin
    .select({ total: count() })
    .from(quizAttempts)
    .where(eq(quizAttempts.roundId, data.roundId));

  if (Number(attemptCountRow?.total ?? 0) > 0) {
    return {
      ok: false,
      error:
        "Cannot edit quiz questions after candidates have already started attempts.",
    };
  }

  const finalDuration =
    data.durationMinutes > 0 && data.questions.length > 0
      ? data.durationMinutes
      : null;

  await dbAdmin.transaction(async (tx) => {
    await tx
      .update(driveRounds)
      .set({ quizDurationMinutes: finalDuration })
      .where(eq(driveRounds.id, data.roundId));

    await tx
      .delete(quizQuestions)
      .where(eq(quizQuestions.roundId, data.roundId));

    if (data.questions.length > 0) {
      await tx.insert(quizQuestions).values(
        data.questions.map((q, idx) => ({
          id: generateUuidV7(),
          clubId: data.clubId,
          roundId: data.roundId,
          prompt: q.prompt,
          optionsJson: q.options,
          correctOptionIndex: q.correctOptionIndex,
          points: q.points,
          sortOrder: idx,
        })),
      );
    }
  });

  await appendAuditLog({
    clubId: data.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "quiz.save",
    targetType: "drive_round",
    targetId: data.roundId,
    diffJson: {
      durationMinutes: finalDuration,
      questionCount: data.questions.length,
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${data.clubSlug}/drives/${data.driveId}/builder`);
  revalidatePath("/dashboard");
  return {
    ok: true,
    message:
      finalDuration !== null
        ? `Saved ${data.questions.length} quiz question(s) (${finalDuration} min).`
        : "Timed quiz disabled for this round.",
  };
}

export async function startOrResumeQuizAttemptAction(input: {
  applicationId: string;
  roundId: string;
}) {
  const ctx = await getAuthContext();
  assertNotImpersonating(ctx, "Starting a timed quiz");

  const [existing] = await dbAdmin
    .select()
    .from(quizAttempts)
    .where(
      and(
        eq(quizAttempts.applicationId, input.applicationId),
        eq(quizAttempts.roundId, input.roundId),
      ),
    )
    .limit(1);

  if (existing) {
    if (existing.applicantUserId !== ctx.effectiveUserId) {
      throw new Error("Quiz attempt access denied.");
    }
    return existing;
  }

  const [appRow] = await dbAdmin
    .select({
      application: applications,
      round: driveRounds,
    })
    .from(applications)
    .innerJoin(driveRounds, eq(driveRounds.id, input.roundId))
    .where(eq(applications.id, input.applicationId))
    .limit(1);

  if (!appRow) throw new Error("Application or round not found.");
  if (appRow.application.applicantUserId !== ctx.effectiveUserId) {
    throw new Error("Only the applicant can start this quiz.");
  }
  if (appRow.application.currentRoundId !== appRow.round.id) {
    throw new Error("You are not currently in this quiz round.");
  }
  if (
    !["SUBMITTED", "SHORTLISTED", "WAITLISTED"].includes(
      appRow.application.status,
    )
  ) {
    throw new Error("Application is not eligible to take this quiz.");
  }
  if (!appRow.round.quizDurationMinutes || appRow.round.quizDurationMinutes <= 0) {
    throw new Error("This round does not have an active timed quiz.");
  }

  const questions = await dbAdmin
    .select()
    .from(quizQuestions)
    .where(eq(quizQuestions.roundId, appRow.round.id))
    .orderBy(asc(quizQuestions.sortOrder));

  if (questions.length === 0) {
    throw new Error("No quiz questions have been configured yet.");
  }

  const seed = computeDrawSeed(appRow.application.id, appRow.round.id, 1);
  const plan = buildDeterministicQuizPlan(questions, seed);
  const startedAt = new Date();
  const expiresAt = new Date(
    startedAt.getTime() + appRow.round.quizDurationMinutes * 60_000,
  );
  const maxScore = questions.reduce((sum, q) => sum + q.points, 0);

  try {
    const [created] = await dbAdmin
      .insert(quizAttempts)
      .values({
        clubId: appRow.application.clubId,
        applicationId: appRow.application.id,
        roundId: appRow.round.id,
        applicantUserId: ctx.effectiveUserId,
        durationMinutes: appRow.round.quizDurationMinutes,
        startedAt,
        expiresAt,
        questionOrderJson: plan.questionOrder,
        optionShuffleJson: plan.optionShuffleJson,
        answersJson: {},
        maxScore,
        status: "IN_PROGRESS",
      })
      .returning();

    return created;
  } catch (err) {
    const code =
      (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      const [winner] = await dbAdmin
        .select()
        .from(quizAttempts)
        .where(
          and(
            eq(quizAttempts.applicationId, input.applicationId),
            eq(quizAttempts.roundId, input.roundId),
          ),
        )
        .limit(1);
      if (winner) return winner;
    }
    throw err;
  }
}

function sanitizeAnswerMap(raw: Record<string, number>): Record<string, number> {
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 10) {
      clean[k] = v;
    }
  }
  return clean;
}

export async function saveQuizProgressAction(input: {
  attemptId: string;
  answersJson: Record<string, number>;
}): Promise<QuizActionResult> {
  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Saving quiz progress");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [attempt] = await dbAdmin
    .select()
    .from(quizAttempts)
    .where(eq(quizAttempts.id, input.attemptId))
    .limit(1);

  if (!attempt || attempt.applicantUserId !== ctx.effectiveUserId) {
    return { ok: false, error: "Quiz attempt not found." };
  }
  if (attempt.status !== "IN_PROGRESS") {
    return { ok: false, error: "Quiz attempt is already finalized." };
  }
  if (isAttemptExpired(attempt.expiresAt, new Date())) {
    return {
      ok: false,
      error: "Timer expired. Please submit your quiz now.",
    };
  }

  const merged = {
    ...(attempt.answersJson ?? {}),
    ...sanitizeAnswerMap(input.answersJson),
  };

  await dbAdmin
    .update(quizAttempts)
    .set({ answersJson: merged })
    .where(eq(quizAttempts.id, attempt.id));

  return { ok: true };
}

export async function submitQuizAttemptAction(input: {
  attemptId: string;
  answersJson: Record<string, number>;
}): Promise<QuizActionResult> {
  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Submitting a timed quiz");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [attempt] = await dbAdmin
    .select()
    .from(quizAttempts)
    .where(eq(quizAttempts.id, input.attemptId))
    .limit(1);

  if (!attempt || attempt.applicantUserId !== ctx.effectiveUserId) {
    return { ok: false, error: "Quiz attempt not found." };
  }

  if (attempt.status !== "IN_PROGRESS") {
    return {
      ok: true,
      autoScore: attempt.autoScore ?? 0,
      maxScore: attempt.maxScore ?? 0,
      status: attempt.status,
      message: "Quiz already submitted.",
    };
  }

  const questions = await dbAdmin
    .select()
    .from(quizQuestions)
    .where(eq(quizQuestions.roundId, attempt.roundId));

  const merged = {
    ...(attempt.answersJson ?? {}),
    ...sanitizeAnswerMap(input.answersJson),
  };
  const grade = gradeQuizAttempt(
    questions,
    attempt.optionShuffleJson ?? {},
    merged,
  );
  const now = new Date();
  const finalStatus = isAttemptExpired(attempt.expiresAt, now)
    ? "EXPIRED"
    : "SUBMITTED";

  await dbAdmin
    .update(quizAttempts)
    .set({
      answersJson: merged,
      autoScore: grade.autoScore,
      maxScore: grade.maxScore,
      submittedAt: now,
      status: finalStatus,
    })
    .where(eq(quizAttempts.id, attempt.id));

  const [clubRow] = await dbAdmin
    .select({ name: clubs.name })
    .from(clubs)
    .where(eq(clubs.id, attempt.clubId))
    .limit(1);

  await dbAdmin.insert(notifications).values({
    userId: ctx.effectiveUserId,
    clubId: attempt.clubId,
    type: "QUIZ_SUBMITTED",
    title: `Quiz completed: ${clubRow?.name ?? "Club"}`,
    body: `Your timed quiz (${finalStatus}) scored ${grade.autoScore}/${grade.maxScore}.`,
    actionUrl: "/dashboard",
  });

  revalidatePath("/dashboard");
  revalidatePath(
    `/dashboard/quiz/${attempt.applicationId}/${attempt.roundId}`,
  );

  return {
    ok: true,
    autoScore: grade.autoScore,
    maxScore: grade.maxScore,
    status: finalStatus,
    message: `Quiz ${finalStatus.toLowerCase()} — Score: ${grade.autoScore}/${grade.maxScore}.`,
  };
}
