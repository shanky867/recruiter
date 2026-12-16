import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import {
  applications,
  clubDomains,
  drivePositions,
  driveRounds,
  evaluations,
  profiles,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  hasPermissionAnywhere,
} from "@/lib/rbac/constants";
import {
  getClubBySlug,
  getUserClubAccess,
  isActiveDriveApplicant,
} from "@/lib/rbac/server";
import {
  compareLeaderboardEntries,
  computeDriveFunnel,
  computeRoundAverages,
} from "@/lib/recruitment/leaderboard";
import { Card } from "@/components/ui/card";
import {
  ApplicantsLeaderboard,
  type LeaderboardRow,
} from "@/components/drives/applicants-leaderboard";

export default async function DriveApplicantsPage({
  params,
}: {
  params: Promise<{ slug: string; driveId: string }>;
}) {
  const { slug, driveId } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  const access = await getUserClubAccess(ctx.effectiveUserId, club.id);
  const canViewAny =
    access &&
    (hasPermissionAnywhere(access, "applicant.view") ||
      hasPermissionAnywhere(access, "decision.finalize"));

  if (!access || !canViewAny) {
    return (
      <Card className="p-6 text-sm text-red-700 dark:text-red-300">
        403 — You need <code>applicant.view</code> or{" "}
        <code>decision.finalize</code> permission to view the applicants
        leaderboard.
      </Card>
    );
  }

  if (await isActiveDriveApplicant(ctx.effectiveUserId, driveId)) {
    return (
      <Card className="border-amber-300 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        Conflict of Interest isolation active: you cannot view applicant
        leaderboards or scorecards in a drive where you hold an active
        application.
      </Card>
    );
  }

  const [driveRows, positions, domains, rounds] = await Promise.all([
    dbAdmin
      .select()
      .from(recruitmentDrives)
      .where(
        and(
          eq(recruitmentDrives.id, driveId),
          eq(recruitmentDrives.clubId, club.id),
        ),
      )
      .limit(1),
    dbAdmin
      .select()
      .from(drivePositions)
      .where(
        and(
          eq(drivePositions.driveId, driveId),
          eq(drivePositions.clubId, club.id),
        ),
      )
      .orderBy(asc(drivePositions.sortOrder)),
    dbAdmin
      .select({ id: clubDomains.id, name: clubDomains.name })
      .from(clubDomains)
      .where(eq(clubDomains.clubId, club.id)),
    dbAdmin
      .select()
      .from(driveRounds)
      .where(eq(driveRounds.driveId, driveId))
      .orderBy(asc(driveRounds.roundNumber)),
  ]);

  const drive = driveRows[0];
  if (!drive) notFound();

  const permittedPositions = positions.filter(
    (p) =>
      hasEffectivePermission(access, "applicant.view", p.domainId) ||
      hasEffectivePermission(access, "decision.finalize", p.domainId),
  );
  const permittedPosIds = permittedPositions.map((p) => p.id);
  const posMap = new Map(permittedPositions.map((p) => [p.id, p]));
  const domainMap = new Map(domains.map((d) => [d.id, d.name]));
  const roundMap = new Map(rounds.map((r) => [r.id, r]));

  const appRows =
    permittedPosIds.length > 0
      ? await dbAdmin
          .select({
            application: applications,
            applicant: profiles,
          })
          .from(applications)
          .innerJoin(profiles, eq(applications.applicantUserId, profiles.id))
          .where(
            and(
              eq(applications.clubId, club.id),
              eq(applications.driveId, drive.id),
              inArray(applications.positionId, permittedPosIds),
              ne(applications.status, "DRAFT"),
            ),
          )
      : [];

  const appIds = appRows.map((a) => a.application.id);
  const evalRows =
    appIds.length > 0
      ? await dbAdmin
          .select({
            evaluation: evaluations,
            evaluatorName: profiles.fullName,
          })
          .from(evaluations)
          .innerJoin(profiles, eq(evaluations.evaluatorUserId, profiles.id))
          .where(inArray(evaluations.applicationId, appIds))
      : [];

  const evalsByApp = new Map<string, typeof evalRows>();
  for (const row of evalRows) {
    const list = evalsByApp.get(row.evaluation.applicationId) ?? [];
    list.push(row);
    evalsByApp.set(row.evaluation.applicationId, list);
  }

  const distinctRoundNumbers = Array.from(
    new Set(rounds.map((r) => r.roundNumber)),
  ).sort((a, b) => a - b);
  const roundNumbersDesc = [...distinctRoundNumbers].sort((a, b) => b - a);

  const sortableRows = appRows.map((row) => {
    const pos = posMap.get(row.application.positionId)!;
    const domainName = domainMap.get(pos.domainId) ?? "Domain";
    const curRound = row.application.currentRoundId
      ? roundMap.get(row.application.currentRoundId)
      : null;

    const appEvalRows = evalsByApp.get(row.application.id) ?? [];
    const submittedEvalItems = appEvalRows
      .filter((ev) => ev.evaluation.submittedAt !== null)
      .map((ev) => {
        const round = roundMap.get(ev.evaluation.roundId);
        return {
          evaluationId: ev.evaluation.id,
          roundId: ev.evaluation.roundId,
          roundNumber: round?.roundNumber ?? 1,
          roundName: round?.name ?? "Round",
          evaluatorName: ev.evaluatorName,
          overallScore: ev.evaluation.overallScore,
          verdict: ev.evaluation.verdict,
          privateComments: ev.evaluation.privateComments,
          submittedAtIso: ev.evaluation.submittedAt!.toISOString(),
          reopenedAtIso: ev.evaluation.reopenedAt?.toISOString() ?? null,
          reopenReason: ev.evaluation.reopenReason,
        };
      })
      .sort((a, b) => a.roundNumber - b.roundNumber);

    const avgs = computeRoundAverages(
      submittedEvalItems.map((e) => ({
        roundNumber: e.roundNumber,
        overallScore: e.overallScore,
        submittedAt: e.submittedAtIso,
      })),
    );

    const canDecide = hasEffectivePermission(
      access,
      "decision.finalize",
      pos.domainId,
    );
    const maskAnonymous =
      drive.anonymousR1 &&
      (curRound?.roundNumber ?? 1) === 1 &&
      !canDecide;

    return {
      applicationId: row.application.id,
      positionId: pos.id,
      positionTitle: pos.title,
      domainName,
      status: row.application.status,
      currentRoundId: row.application.currentRoundId,
      currentRoundLabel: curRound
        ? `R${curRound.roundNumber}: ${curRound.name}`
        : "Unassigned",
      candidateLabel: maskAnonymous
        ? `Candidate #${row.application.id.slice(-6).toUpperCase()}`
        : `${row.applicant.fullName}${row.applicant.srn ? ` (${row.applicant.srn})` : ""}`,
      candidateSubline: `${row.applicant.campus} · ${row.applicant.branch} · Sem ${row.applicant.semester}${maskAnonymous ? "" : ` · ${row.applicant.email}`}`,
      isAnonymousMasked: maskAnonymous,
      overallAvg: avgs.overallAvg,
      roundAverages: avgs.roundAverages,
      manualTiebreakRank: row.application.manualTiebreakRank,
      submittedAtMs: row.application.submittedAt
        ? row.application.submittedAt.getTime()
        : null,
      submittedAtIso: row.application.submittedAt
        ? row.application.submittedAt.toISOString()
        : null,
      offerExpiresAtIso: row.application.offerExpiresAt
        ? row.application.offerExpiresAt.toISOString()
        : null,
      evaluations: submittedEvalItems,
      canDecide,
      canReopen: canDecide,
    };
  });

  sortableRows.sort((a, b) =>
    compareLeaderboardEntries(a, b, roundNumbersDesc),
  );

  const rankedRows: LeaderboardRow[] = sortableRows.map((row, idx) => ({
    rank: idx + 1,
    applicationId: row.applicationId,
    positionId: row.positionId,
    positionTitle: row.positionTitle,
    domainName: row.domainName,
    status: row.status,
    currentRoundId: row.currentRoundId,
    currentRoundLabel: row.currentRoundLabel,
    candidateLabel: row.candidateLabel,
    candidateSubline: row.candidateSubline,
    isAnonymousMasked: row.isAnonymousMasked,
    overallAvg: row.overallAvg,
    roundAverages: row.roundAverages,
    manualTiebreakRank: row.manualTiebreakRank,
    submittedAtIso: row.submittedAtIso,
    offerExpiresAtIso: row.offerExpiresAtIso,
    evaluations: row.evaluations,
    canDecide: row.canDecide,
    canReopen: row.canReopen,
  }));

  const funnel = computeDriveFunnel(
    appRows.map((row) => {
      const curRound = row.application.currentRoundId
        ? roundMap.get(row.application.currentRoundId)
        : null;
      return {
        positionId: row.application.positionId,
        status: row.application.status,
        currentRoundNumber: curRound?.roundNumber ?? null,
        campus: row.applicant.campus,
        branch: row.applicant.branch,
        semester: row.applicant.semester,
      };
    }),
    permittedPositions.map((p) => ({
      id: p.id,
      title: p.title,
      seats: p.seats,
    })),
  );

  const canExport = permittedPositions.some((p) =>
    hasEffectivePermission(access, "applicant.export", p.domainId),
  );
  const canDecideAny = permittedPositions.some((p) =>
    hasEffectivePermission(access, "decision.finalize", p.domainId),
  );

  return (
    <ApplicantsLeaderboard
      clubId={club.id}
      clubSlug={club.slug}
      driveId={drive.id}
      driveTitle={drive.title}
      driveStatus={drive.status}
      roundNumbers={distinctRoundNumbers}
      positions={permittedPositions.map((p) => ({
        id: p.id,
        title: p.title,
        domainName: domainMap.get(p.domainId) ?? "Domain",
      }))}
      rows={rankedRows}
      funnel={funnel}
      canExport={canExport}
      canDecideAny={canDecideAny}
    />
  );
}
