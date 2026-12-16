import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { startOrResumeQuizAttemptAction } from "@/actions/quizzes";
import { dbAdmin } from "@/db";
import {
  applications,
  clubs,
  drivePositions,
  driveRounds,
  quizQuestions,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { Card } from "@/components/ui/card";
import {
  TimedQuizPlayer,
  type SanitizedQuizQuestion,
} from "@/components/quiz/timed-quiz-player";

function computeInitialSecondsLeft(expiresAt: Date): number {
  return Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
}

export default async function CandidateQuizPage({
  params,
}: {
  params: Promise<{ applicationId: string; roundId: string }>;
}) {
  const { applicationId, roundId } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  if (ctx.isImpersonating) {
    return (
      <Card className="mx-auto max-w-lg p-6 text-sm text-amber-800">
        Taking timed candidate quizzes is disabled during Super-Admin
        impersonation.
      </Card>
    );
  }

  const [meta] = await dbAdmin
    .select({
      application: applications,
      clubName: clubs.name,
      positionTitle: drivePositions.title,
      roundName: driveRounds.name,
    })
    .from(applications)
    .innerJoin(clubs, eq(applications.clubId, clubs.id))
    .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
    .innerJoin(driveRounds, eq(driveRounds.id, roundId))
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.applicantUserId, ctx.effectiveUserId),
      ),
    )
    .limit(1);

  if (!meta) notFound();

  let attempt;
  try {
    attempt = await startOrResumeQuizAttemptAction({
      applicationId,
      roundId,
    });
  } catch (e) {
    return (
      <Card className="mx-auto max-w-lg space-y-3 p-6 text-sm">
        <p className="font-semibold text-red-700 dark:text-red-300">
          Cannot launch timed quiz
        </p>
        <p className="text-slate-600 dark:text-slate-400">
          {(e as Error).message}
        </p>
        <Link href="/dashboard" className="text-blue-600 hover:underline">
          &larr; Back to Dashboard
        </Link>
      </Card>
    );
  }

  const bankQuestions = await dbAdmin
    .select({
      id: quizQuestions.id,
      prompt: quizQuestions.prompt,
      optionsJson: quizQuestions.optionsJson,
      points: quizQuestions.points,
    })
    .from(quizQuestions)
    .where(eq(quizQuestions.roundId, roundId));

  const qById = new Map(bankQuestions.map((q) => [q.id, q]));
  const shuffleMap = attempt.optionShuffleJson ?? {};
  const orderedIds =
    attempt.questionOrderJson.length > 0
      ? attempt.questionOrderJson
      : bankQuestions.map((q) => q.id);

  // Never serialize correctOptionIndex to client props
  const sanitizedQuestions: SanitizedQuizQuestion[] = orderedIds
    .map((qId) => {
      const q = qById.get(qId);
      if (!q) return null;
      const perm = shuffleMap[qId];
      const options = perm
        ? perm.map((origIdx) => q.optionsJson[origIdx] ?? "")
        : q.optionsJson;
      return {
        questionId: q.id,
        prompt: q.prompt,
        points: q.points,
        options,
      };
    })
    .filter((q): q is SanitizedQuizQuestion => q !== null);

  return (
    <TimedQuizPlayer
      clubName={meta.clubName}
      positionTitle={meta.positionTitle}
      roundName={meta.roundName}
      attemptId={attempt.id}
      initialStatus={attempt.status}
      initialSecondsLeft={computeInitialSecondsLeft(attempt.expiresAt)}
      initialAnswers={attempt.answersJson ?? {}}
      initialAutoScore={attempt.autoScore}
      maxScore={attempt.maxScore ?? 0}
      questions={sanitizedQuestions}
    />
  );
}
