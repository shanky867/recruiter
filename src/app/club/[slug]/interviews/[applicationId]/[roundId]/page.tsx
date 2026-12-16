import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import {
  applications,
  clubDomains,
  drivePositions,
  driveRounds,
  drawnQuestionSets,
  evaluations,
  evaluatorCoiFlags,
  formFields,
  forms,
  interviewSlots,
  profiles,
  recruitmentDrives,
  roundEvaluators,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import {
  getClubBySlug,
  getUserClubAccess,
  isActiveDriveApplicant,
} from "@/lib/rbac/server";
import { Card } from "@/components/ui/card";
import {
  LiveCockpit,
  type CockpitFormAnswer,
} from "@/components/interviews/live-cockpit";

export default async function LiveInterviewCockpitPage({
  params,
}: {
  params: Promise<{
    slug: string;
    applicationId: string;
    roundId: string;
  }>;
}) {
  const { slug, applicationId, roundId } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  const access = await getUserClubAccess(ctx.effectiveUserId, club.id);
  if (!access) {
    return (
      <Card className="p-6 text-sm text-red-700">
        Active club membership required.
      </Card>
    );
  }

  const [row] = await dbAdmin
    .select({
      application: applications,
      applicant: profiles,
      position: drivePositions,
      domain: clubDomains,
      round: driveRounds,
      drive: recruitmentDrives,
    })
    .from(applications)
    .innerJoin(profiles, eq(applications.applicantUserId, profiles.id))
    .innerJoin(drivePositions, eq(applications.positionId, drivePositions.id))
    .innerJoin(clubDomains, eq(drivePositions.domainId, clubDomains.id))
    .innerJoin(
      recruitmentDrives,
      eq(applications.driveId, recruitmentDrives.id),
    )
    .innerJoin(driveRounds, eq(driveRounds.id, roundId))
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.clubId, club.id),
      ),
    )
    .limit(1);

  if (
    !row ||
    row.round.driveId !== row.drive.id ||
    row.round.positionId !== row.position.id
  ) {
    notFound();
  }

  // COI guards
  if (
    row.application.applicantUserId === ctx.effectiveUserId ||
    (await isActiveDriveApplicant(ctx.effectiveUserId, row.drive.id))
  ) {
    return (
      <Card className="border-amber-300 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        Access blocked by Conflict of Interest isolation: active applicants
        cannot inspect or evaluate applications in this drive.
      </Card>
    );
  }

  const [coi] = await dbAdmin
    .select({ id: evaluatorCoiFlags.id })
    .from(evaluatorCoiFlags)
    .where(
      and(
        eq(evaluatorCoiFlags.applicationId, row.application.id),
        eq(evaluatorCoiFlags.evaluatorUserId, ctx.effectiveUserId),
      ),
    )
    .limit(1);

  if (coi) {
    return (
      <Card className="border-red-300 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
        You flagged a Conflict of Interest for this candidate and are recused
        from their evaluation cockpit.
      </Card>
    );
  }

  const [assigned] = await dbAdmin
    .select({ roundId: roundEvaluators.roundId })
    .from(roundEvaluators)
    .where(
      and(
        eq(roundEvaluators.roundId, row.round.id),
        eq(roundEvaluators.userId, ctx.effectiveUserId),
      ),
    )
    .limit(1);

  const canEvaluate =
    (Boolean(assigned) &&
      hasEffectivePermission(
        access,
        "interview.evaluate",
        row.position.domainId,
      )) ||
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

  if (!canEvaluate) {
    return (
      <Card className="p-6 text-sm text-red-700">
        403 — You are not assigned as an evaluator for this round.
      </Card>
    );
  }

  const canLeadDomain = hasEffectivePermission(
    access,
    "decision.finalize",
    row.position.domainId,
  );
  const maskAnonymous =
    row.drive.anonymousR1 && row.round.roundNumber === 1 && !canLeadDomain;

  // Load form fields, active slot, drawn set, current round evaluations, prior rounds
  const [driveFormRows, slotRows, drawnRows, currentEvalRows, priorRoundRows] =
    await Promise.all([
      dbAdmin
        .select({
          fieldId: formFields.id,
          label: formFields.label,
          fieldType: formFields.fieldType,
          positionId: formFields.positionId,
        })
        .from(forms)
        .innerJoin(formFields, eq(formFields.formId, forms.id))
        .where(
          and(
            eq(forms.ownerType, "RECRUITMENT_DRIVE"),
            eq(forms.ownerId, row.drive.id),
          ),
        )
        .orderBy(asc(formFields.sortOrder)),
      dbAdmin
        .select({
          slot: interviewSlots,
          interviewerName: profiles.fullName,
        })
        .from(interviewSlots)
        .innerJoin(profiles, eq(interviewSlots.interviewerUserId, profiles.id))
        .where(
          and(
            eq(interviewSlots.applicationId, row.application.id),
            eq(interviewSlots.roundId, row.round.id),
            inArray(interviewSlots.status, [
              "SCHEDULED",
              "RESCHEDULE_REQUESTED",
              "COMPLETED",
            ]),
          ),
        )
        .orderBy(desc(interviewSlots.createdAt))
        .limit(1),
      dbAdmin
        .select()
        .from(drawnQuestionSets)
        .where(
          and(
            eq(drawnQuestionSets.applicationId, row.application.id),
            eq(drawnQuestionSets.roundId, row.round.id),
            eq(drawnQuestionSets.isActive, true),
          ),
        )
        .limit(1),
      dbAdmin
        .select({
          evaluation: evaluations,
          evaluatorName: profiles.fullName,
        })
        .from(evaluations)
        .innerJoin(profiles, eq(evaluations.evaluatorUserId, profiles.id))
        .where(
          and(
            eq(evaluations.applicationId, row.application.id),
            eq(evaluations.roundId, row.round.id),
          ),
        ),
      dbAdmin
        .select({
          roundNumber: driveRounds.roundNumber,
          roundName: driveRounds.name,
          evaluatorName: profiles.fullName,
          overallScore: evaluations.overallScore,
          verdict: evaluations.verdict,
          privateComments: evaluations.privateComments,
          submittedAt: evaluations.submittedAt,
        })
        .from(evaluations)
        .innerJoin(driveRounds, eq(evaluations.roundId, driveRounds.id))
        .innerJoin(profiles, eq(evaluations.evaluatorUserId, profiles.id))
        .where(
          and(
            eq(evaluations.applicationId, row.application.id),
            lt(driveRounds.roundNumber, row.round.roundNumber),
          ),
        )
        .orderBy(asc(driveRounds.roundNumber)),
    ]);

  const rawAnswers = row.application.answersJson ?? {};
  const formAnswers: CockpitFormAnswer[] = driveFormRows
    .filter((f) => f.positionId === null || f.positionId === row.position.id)
    .map((f) => ({
      fieldId: f.fieldId,
      label: f.label,
      fieldType: f.fieldType,
      value: rawAnswers[f.fieldId],
    }));

  const myEvalRow = currentEvalRows.find(
    (e) => e.evaluation.evaluatorUserId === ctx.effectiveUserId,
  );
  const myEval = myEvalRow
    ? {
        overallScore: myEvalRow.evaluation.overallScore,
        verdict: myEvalRow.evaluation.verdict as "PASS" | "FAIL",
        questionNotesJson: myEvalRow.evaluation.questionNotesJson ?? {},
        privateComments: myEvalRow.evaluation.privateComments,
        submittedAtIso: myEvalRow.evaluation.submittedAt?.toISOString() ?? null,
        isLocked: Boolean(
          myEvalRow.evaluation.submittedAt &&
            (!myEvalRow.evaluation.reopenedAt ||
              myEvalRow.evaluation.submittedAt >
                myEvalRow.evaluation.reopenedAt),
        ),
      }
    : null;

  const siblingEvals = currentEvalRows.filter(
    (e) =>
      e.evaluation.evaluatorUserId !== ctx.effectiveUserId &&
      e.evaluation.submittedAt !== null,
  );
  const canRevealSiblings = Boolean(myEval?.isLocked || canLeadDomain);

  const activeSlotRow = slotRows[0];
  const drawnRow = drawnRows[0];

  return (
    <LiveCockpit
      clubSlug={club.slug}
      clubName={club.name}
      applicationId={row.application.id}
      appStatus={row.application.status}
      driveTitle={row.drive.title}
      positionTitle={row.position.title}
      domainName={row.domain.name}
      round={{
        id: row.round.id,
        roundNumber: row.round.roundNumber,
        name: row.round.name,
        mode: row.round.mode,
        recipe: row.round.questionRecipeJson ?? {
          easy: 2,
          medium: 2,
          hard: 1,
          tags: [],
        },
      }}
      candidate={{
        isAnonymousMasked: maskAnonymous,
        displayName: maskAnonymous
          ? `Candidate #${row.application.id.slice(-6).toUpperCase()}`
          : row.applicant.fullName,
        srn: maskAnonymous ? null : row.applicant.srn,
        email: maskAnonymous ? null : row.applicant.email,
        phone: maskAnonymous ? null : row.applicant.phone,
        campus: row.applicant.campus,
        branch: row.applicant.branch,
        semester: row.applicant.semester,
      }}
      activeSlot={
        activeSlotRow
          ? {
              id: activeSlotRow.slot.id,
              mode: activeSlotRow.slot.mode,
              startsAtIso: activeSlotRow.slot.startsAt.toISOString(),
              endsAtIso: activeSlotRow.slot.endsAt.toISOString(),
              venueRoom: activeSlotRow.slot.venueRoom,
              meetingUrl: activeSlotRow.slot.meetingUrl,
              isJitsi: activeSlotRow.slot.isJitsi,
              status: activeSlotRow.slot.status,
              interviewerName: activeSlotRow.interviewerName,
            }
          : null
      }
      formAnswers={formAnswers}
      priorEvaluations={priorRoundRows
        .filter((p) => p.submittedAt !== null)
        .map((p) => ({
          roundNumber: p.roundNumber,
          roundName: p.roundName,
          evaluatorName: p.evaluatorName,
          overallScore: p.overallScore,
          verdict: p.verdict,
          privateComments: p.privateComments,
        }))}
      initialDrawnSet={
        drawnRow
          ? {
              id: drawnRow.id,
              drawVersion: drawnRow.drawVersion,
              seed: drawnRow.seed,
              shortageWarning: drawnRow.shortageWarning,
              questionsSnapshotJson: drawnRow.questionsSnapshotJson,
              regenerateReason: drawnRow.regenerateReason,
              createdAt: drawnRow.createdAt.toISOString(),
            }
          : null
      }
      myEvaluation={myEval}
      siblingSummary={{
        canReveal: canRevealSiblings,
        hiddenCount: siblingEvals.length,
        revealed: canRevealSiblings
          ? siblingEvals.map((s) => ({
              evaluatorName: s.evaluatorName,
              overallScore: s.evaluation.overallScore,
              verdict: s.evaluation.verdict,
              privateComments: s.evaluation.privateComments,
              submittedAtIso: s.evaluation.submittedAt!.toISOString(),
            }))
          : [],
      }}
    />
  );
}
