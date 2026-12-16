export interface RoundEvaluationInput {
  roundNumber: number;
  overallScore: number;
  submittedAt: Date | string | null;
}

export interface RoundAveragesResult {
  roundAverages: Record<number, number>;
  overallAvg: number | null;
  submittedCount: number;
}

export function computeRoundAverages(
  evals: readonly RoundEvaluationInput[],
): RoundAveragesResult {
  const byRound = new Map<number, number[]>();
  let totalSum = 0;
  let totalCount = 0;

  for (const ev of evals) {
    if (!ev.submittedAt) continue;
    const list = byRound.get(ev.roundNumber) ?? [];
    list.push(ev.overallScore);
    byRound.set(ev.roundNumber, list);
    totalSum += ev.overallScore;
    totalCount += 1;
  }

  const roundAverages: Record<number, number> = {};
  for (const [roundNumber, scores] of byRound.entries()) {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    roundAverages[roundNumber] = Number(avg.toFixed(2));
  }

  return {
    roundAverages,
    overallAvg: totalCount > 0 ? Number((totalSum / totalCount).toFixed(2)) : null,
    submittedCount: totalCount,
  };
}

export interface LeaderboardSortableEntry {
  applicationId: string;
  overallAvg: number | null;
  roundAverages: Record<number, number>;
  manualTiebreakRank: number | null;
  submittedAtMs: number | null;
}

function compareDescNullable(a: number | null | undefined, b: number | null | undefined): number {
  const aHas = a !== null && a !== undefined;
  const bHas = b !== null && b !== undefined;
  if (aHas && !bHas) return -1;
  if (!aHas && bHas) return 1;
  if (aHas && bHas && a !== b) return b - a;
  return 0;
}

function compareAscNullable(a: number | null | undefined, b: number | null | undefined): number {
  const aHas = a !== null && a !== undefined;
  const bHas = b !== null && b !== undefined;
  if (aHas && !bHas) return -1;
  if (!aHas && bHas) return 1;
  if (aHas && bHas && a !== b) return a - b;
  return 0;
}

/**
 * Deterministic leaderboard comparator:
 * 1) Overall average DESC (unscored last)
 * 2) Final Round -> Previous Round -> ... -> R1 average DESC
 * 3) Manual Lead tie-break rank ASC (lower rank wins)
 * 4) Submission timestamp ASC (earlier wins)
 * 5) Application ID ASC
 */
export function compareLeaderboardEntries(
  a: LeaderboardSortableEntry,
  b: LeaderboardSortableEntry,
  roundNumbersDesc: readonly number[],
): number {
  const overallCmp = compareDescNullable(a.overallAvg, b.overallAvg);
  if (overallCmp !== 0) return overallCmp;

  for (const roundNum of roundNumbersDesc) {
    const rCmp = compareDescNullable(
      a.roundAverages[roundNum],
      b.roundAverages[roundNum],
    );
    if (rCmp !== 0) return rCmp;
  }

  const tieCmp = compareAscNullable(a.manualTiebreakRank, b.manualTiebreakRank);
  if (tieCmp !== 0) return tieCmp;

  const subCmp = compareAscNullable(a.submittedAtMs, b.submittedAtMs);
  if (subCmp !== 0) return subCmp;

  return a.applicationId < b.applicationId
    ? -1
    : a.applicationId > b.applicationId
      ? 1
      : 0;
}

export interface FunnelApplicationInput {
  positionId: string;
  status: string;
  currentRoundNumber: number | null;
  campus: string;
  branch: string;
  semester: number;
}

export interface PositionFunnelStats {
  positionId: string;
  title: string;
  seats: number;
  applied: number;
  shortlisted: number;
  offered: number;
  accepted: number;
  waitlisted: number;
  rejected: number;
  withdrawn: number;
}

export interface DriveFunnelSummary {
  totalNonDraft: number;
  positions: PositionFunnelStats[];
  byCampus: Array<{ label: string; count: number }>;
  byBranch: Array<{ label: string; count: number }>;
  bySemester: Array<{ label: string; count: number }>;
}

function toSortedBreakdown(map: Map<string, number>, numericAsc = false) {
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => {
      if (numericAsc) {
        return Number(a.label) - Number(b.label);
      }
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
}

export function computeDriveFunnel(
  apps: readonly FunnelApplicationInput[],
  positions: readonly { id: string; title: string; seats: number }[],
): DriveFunnelSummary {
  const statsByPos = new Map<string, PositionFunnelStats>();
  for (const pos of positions) {
    statsByPos.set(pos.id, {
      positionId: pos.id,
      title: pos.title,
      seats: pos.seats,
      applied: 0,
      shortlisted: 0,
      offered: 0,
      accepted: 0,
      waitlisted: 0,
      rejected: 0,
      withdrawn: 0,
    });
  }

  const campusCounts = new Map<string, number>();
  const branchCounts = new Map<string, number>();
  const semesterCounts = new Map<string, number>();
  let totalNonDraft = 0;

  for (const app of apps) {
    if (app.status === "DRAFT") continue;
    totalNonDraft += 1;

    campusCounts.set(app.campus, (campusCounts.get(app.campus) ?? 0) + 1);
    branchCounts.set(app.branch, (branchCounts.get(app.branch) ?? 0) + 1);
    const semKey = String(app.semester);
    semesterCounts.set(semKey, (semesterCounts.get(semKey) ?? 0) + 1);

    const posStats = statsByPos.get(app.positionId);
    if (!posStats) continue;

    posStats.applied += 1;

    if (app.status === "WITHDRAWN") {
      posStats.withdrawn += 1;
      continue;
    }

    if (
      app.status === "SHORTLISTED" ||
      app.status === "OFFERED" ||
      app.status === "ACCEPTED" ||
      app.status === "DECLINED" ||
      (app.currentRoundNumber !== null && app.currentRoundNumber > 1)
    ) {
      posStats.shortlisted += 1;
    }

    if (
      app.status === "OFFERED" ||
      app.status === "ACCEPTED" ||
      app.status === "DECLINED"
    ) {
      posStats.offered += 1;
    }

    if (app.status === "ACCEPTED") posStats.accepted += 1;
    if (app.status === "WAITLISTED") posStats.waitlisted += 1;
    if (app.status === "REJECTED") posStats.rejected += 1;
  }

  return {
    totalNonDraft,
    positions: Array.from(statsByPos.values()),
    byCampus: toSortedBreakdown(campusCounts),
    byBranch: toSortedBreakdown(branchCounts),
    bySemester: toSortedBreakdown(semesterCounts, true),
  };
}
