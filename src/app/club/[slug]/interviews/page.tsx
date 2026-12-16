import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import {
  applications,
  clubDomains,
  clubMembers,
  drivePositions,
  driveRounds,
  evaluations,
  evaluatorCoiFlags,
  interviewSlots,
  profiles,
  recruitmentDrives,
  roundEvaluators,
  roundSlotOffers,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  hasPermissionAnywhere,
} from "@/lib/rbac/constants";
import { getClubBySlug, getUserClubAccess } from "@/lib/rbac/server";
import { Card } from "@/components/ui/card";
import {
  InterviewerQueue,
  type QueueCandidateRow,
} from "@/components/interviews/interviewer-queue";
import { SlotOffersPanel } from "@/components/interviews/slot-offers-panel";

export default async function ClubInterviewsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  const access = await getUserClubAccess(ctx.effectiveUserId, club.id);
  const canEnter =
    access &&
    (hasPermissionAnywhere(access, "interview.evaluate") ||
      hasPermissionAnywhere(access, "interview.schedule.all") ||
      hasPermissionAnywhere(access, "decision.finalize"));

  if (!access || !canEnter) {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-red-700 dark:text-red-300">
          403 — Interviewer Workspace Restricted
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          You need evaluation or scheduling permissions in {club.name} to access
          the interviewer queue.
        </p>
      </Card>
    );
  }

  // Drives where caller is an active applicant (COI exclusion)
  const callerActiveApps = await dbAdmin
    .select({ driveId: applications.driveId })
    .from(applications)
    .where(
      and(
        eq(applications.clubId, club.id),
        eq(applications.applicantUserId, ctx.effectiveUserId),
        ne(applications.status, "WITHDRAWN"),
      ),
    );
  const coiDriveIds = new Set(callerActiveApps.map((a) => a.driveId));

  // Caller COI candidate flags
  const coiFlags = await dbAdmin
    .select({ applicationId: evaluatorCoiFlags.applicationId })
    .from(evaluatorCoiFlags)
    .where(
      and(
        eq(evaluatorCoiFlags.clubId, club.id),
        eq(evaluatorCoiFlags.evaluatorUserId, ctx.effectiveUserId),
      ),
    );
  const coiAppIds = new Set(coiFlags.map((c) => c.applicationId));

  // Assigned rounds + domains + drives in club
  const [assignedRows, roundRows, domainRows, memberRows] = await Promise.all([
    dbAdmin
      .select({ roundId: roundEvaluators.roundId })
      .from(roundEvaluators)
      .where(
        and(
          eq(roundEvaluators.clubId, club.id),
          eq(roundEvaluators.userId, ctx.effectiveUserId),
        ),
      ),
    dbAdmin
      .select({
        round: driveRounds,
        position: drivePositions,
        drive: recruitmentDrives,
      })
      .from(driveRounds)
      .innerJoin(drivePositions, eq(driveRounds.positionId, drivePositions.id))
      .innerJoin(
        recruitmentDrives,
        eq(driveRounds.driveId, recruitmentDrives.id),
      )
      .where(eq(driveRounds.clubId, club.id)),
    dbAdmin
      .select({ id: clubDomains.id, name: clubDomains.name })
      .from(clubDomains)
      .where(eq(clubDomains.clubId, club.id)),
    dbAdmin
      .select({
        userId: profiles.id,
        fullName: profiles.fullName,
        srn: profiles.srn,
      })
      .from(clubMembers)
      .innerJoin(profiles, eq(clubMembers.userId, profiles.id))
      .where(
        and(
          eq(clubMembers.clubId, club.id),
          eq(clubMembers.status, "ACTIVE"),
        ),
      ),
  ]);

  const assignedRoundSet = new Set(assignedRows.map((r) => r.roundId));
  const domainNameById = new Map(domainRows.map((d) => [d.id, d.name]));

  const accessibleRounds = roundRows.filter((r) => {
    if (coiDriveIds.has(r.drive.id)) return false;
    if (r.drive.status === "ARCHIVED") return false;
    const isAssigned =
      assignedRoundSet.has(r.round.id) &&
      hasEffectivePermission(access, "interview.evaluate", r.position.domainId);
    const isLead =
      hasEffectivePermission(access, "decision.finalize", r.position.domainId) ||
      hasEffectivePermission(
        access,
        "interview.schedule.all",
        r.position.domainId,
      );
    return isAssigned || isLead;
  });

  const accessiblePositionIds = Array.from(
    new Set(accessibleRounds.map((r) => r.position.id)),
  );
  const accessibleRoundIds = accessibleRounds.map((r) => r.round.id);

  const [candidateRows, slotRows, myEvalRows, offerRows] =
    accessiblePositionIds.length > 0 && accessibleRoundIds.length > 0
      ? await Promise.all([
          dbAdmin
            .select({
              application: applications,
              applicant: {
                id: profiles.id,
                fullName: profiles.fullName,
                srn: profiles.srn,
                campus: profiles.campus,
                branch: profiles.branch,
                semester: profiles.semester,
              },
            })
            .from(applications)
            .innerJoin(profiles, eq(applications.applicantUserId, profiles.id))
            .where(
              and(
                eq(applications.clubId, club.id),
                inArray(applications.positionId, accessiblePositionIds),
                inArray(applications.status, [
                  "SUBMITTED",
                  "SHORTLISTED",
                  "WAITLISTED",
                ]),
              ),
            ),
          dbAdmin
            .select({
              slot: interviewSlots,
              interviewerName: profiles.fullName,
            })
            .from(interviewSlots)
            .innerJoin(
              profiles,
              eq(interviewSlots.interviewerUserId, profiles.id),
            )
            .where(
              and(
                eq(interviewSlots.clubId, club.id),
                inArray(interviewSlots.roundId, accessibleRoundIds),
                inArray(interviewSlots.status, [
                  "SCHEDULED",
                  "RESCHEDULE_REQUESTED",
                  "COMPLETED",
                ]),
              ),
            )
            .orderBy(desc(interviewSlots.createdAt)),
          dbAdmin
            .select()
            .from(evaluations)
            .where(
              and(
                eq(evaluations.clubId, club.id),
                eq(evaluations.evaluatorUserId, ctx.effectiveUserId),
                inArray(evaluations.roundId, accessibleRoundIds),
              ),
            ),
          dbAdmin
            .select({
              offer: roundSlotOffers,
              interviewerName: profiles.fullName,
            })
            .from(roundSlotOffers)
            .innerJoin(
              profiles,
              eq(roundSlotOffers.interviewerUserId, profiles.id),
            )
            .where(
              and(
                eq(roundSlotOffers.clubId, club.id),
                inArray(roundSlotOffers.roundId, accessibleRoundIds),
                inArray(roundSlotOffers.status, ["OPEN", "BOOKED"]),
              ),
            )
            .orderBy(roundSlotOffers.startsAt),
        ])
      : [[], [], [], []];

  const slotByAppRound = new Map<
    string,
    QueueCandidateRow["activeSlot"]
  >();
  for (const s of slotRows) {
    const k = `${s.slot.applicationId}:${s.slot.roundId}`;
    if (!slotByAppRound.has(k)) {
      slotByAppRound.set(k, {
        id: s.slot.id,
        interviewerUserId: s.slot.interviewerUserId,
        interviewerName: s.interviewerName,
        mode: s.slot.mode as "ONLINE" | "OFFLINE",
        startsAtIso: s.slot.startsAt.toISOString(),
        endsAtIso: s.slot.endsAt.toISOString(),
        venueRoom: s.slot.venueRoom,
        meetingUrl: s.slot.meetingUrl,
        isJitsi: s.slot.isJitsi,
        status: s.slot.status,
        rescheduleReason: s.slot.rescheduleReason,
      });
    }
  }

  const evalByAppRound = new Map<string, typeof evaluations.$inferSelect>();
  for (const ev of myEvalRows) {
    evalByAppRound.set(`${ev.applicationId}:${ev.roundId}`, ev);
  }

  const queue: QueueCandidateRow[] = [];
  for (const cand of candidateRows) {
    if (cand.applicant.id === ctx.effectiveUserId) continue;
    if (coiAppIds.has(cand.application.id)) continue;

    for (const r of accessibleRounds) {
      if (r.position.id !== cand.application.positionId) continue;
      const key = `${cand.application.id}:${r.round.id}`;
      const slot = slotByAppRound.get(key) ?? null;
      const myEval = evalByAppRound.get(key);
      const isCurrent = cand.application.currentRoundId === r.round.id;

      const canLeadDomain = hasEffectivePermission(
        access,
        "decision.finalize",
        r.position.domainId,
      );
      const maskAnonymous =
        r.drive.anonymousR1 && r.round.roundNumber === 1 && !canLeadDomain;

      const candidateLabel = maskAnonymous
        ? `Candidate #${cand.application.id.slice(-6).toUpperCase()}`
        : `${cand.applicant.fullName} (${cand.applicant.srn})`;

      const candidateSubline = `${cand.applicant.campus} · ${cand.applicant.branch} · Sem ${cand.applicant.semester}`;

      queue.push({
        applicationId: cand.application.id,
        driveId: r.drive.id,
        driveTitle: r.drive.title,
        positionId: r.position.id,
        positionTitle: r.position.title,
        domainId: r.position.domainId,
        domainName: domainNameById.get(r.position.domainId) ?? "Domain",
        roundId: r.round.id,
        roundNumber: r.round.roundNumber,
        roundName: r.round.name,
        roundMode: r.round.mode as "ASYNC_FORM" | "ONLINE" | "OFFLINE",
        defaultVenue: r.round.defaultVenue,
        defaultMeetingUrl: r.round.defaultMeetingUrl,
        isCurrentRound: isCurrent,
        appStatus: cand.application.status,
        candidateLabel,
        candidateSubline,
        myEvaluationSubmitted: Boolean(myEval?.submittedAt),
        myEvaluationVerdict: myEval?.verdict ?? null,
        myEvaluationScore: myEval?.overallScore ?? null,
        activeSlot: slot,
        canScheduleAll: hasEffectivePermission(
          access,
          "interview.schedule.all",
          r.position.domainId,
        ),
      });
    }
  }

  queue.sort((a, b) => {
    const aAlert = a.activeSlot?.status === "RESCHEDULE_REQUESTED" ? 0 : 1;
    const bAlert = b.activeSlot?.status === "RESCHEDULE_REQUESTED" ? 0 : 1;
    if (aAlert !== bAlert) return aAlert - bAlert;
    if (a.isCurrentRound !== b.isCurrentRound) return a.isCurrentRound ? -1 : 1;
    return a.roundNumber - b.roundNumber;
  });

  const roundLabelById = new Map(
    accessibleRounds.map((r) => [
      r.round.id,
      `${r.position.title} — R${r.round.roundNumber}: ${r.round.name}`,
    ]),
  );

  const schedulableRoundTargets = accessibleRounds
    .filter(
      (r) =>
        hasEffectivePermission(
          access,
          "interview.schedule.assigned",
          r.position.domainId,
        ) ||
        hasEffectivePermission(
          access,
          "interview.schedule.all",
          r.position.domainId,
        ),
    )
    .map((r) => ({
      roundId: r.round.id,
      label: roundLabelById.get(r.round.id) ?? r.round.name,
      mode: r.round.mode,
      defaultVenue: r.round.defaultVenue,
      canScheduleAll: hasEffectivePermission(
        access,
        "interview.schedule.all",
        r.position.domainId,
      ),
    }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">My Interviews &amp; Candidate Queue</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Allot interview slots (with GIST overlap protection &amp; Jitsi room
          generator) and launch the 50/50 Live Interview Cockpit.
        </p>
      </div>

      {coiDriveIds.size > 0 && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          Conflict of Interest isolation is active: drives where you hold an
          active application are automatically hidden from your evaluation queue.
        </Card>
      )}

      <SlotOffersPanel
        clubId={club.id}
        clubSlug={club.slug}
        currentUserId={ctx.effectiveUserId}
        rounds={schedulableRoundTargets}
        panelists={memberRows}
        offers={offerRows.map((o) => ({
          id: o.offer.id,
          roundLabel: roundLabelById.get(o.offer.roundId) ?? "Round",
          interviewerName: o.interviewerName,
          mode: o.offer.mode,
          startsAtIso: o.offer.startsAt.toISOString(),
          venueRoom: o.offer.venueRoom,
          meetingUrl: o.offer.meetingUrl,
          status: o.offer.status,
        }))}
      />

      <InterviewerQueue
        clubSlug={club.slug}
        currentUserId={ctx.effectiveUserId}
        candidates={queue}
        panelists={memberRows}
      />
    </div>
  );
}
