import { describe, expect, it } from "vitest";
import { buildCsvString, neutralizeCsvCell } from "@/lib/recruitment/csv";
import {
  compareLeaderboardEntries,
  computeDriveFunnel,
  computeRoundAverages,
} from "@/lib/recruitment/leaderboard";
import {
  isBulkDecisionMutable,
  resolveOfferAcceptancePlan,
} from "@/lib/recruitment/offers";

describe("Milestone 5 — Leaderboard Tie-Breakers, Offers, Funnel & CSV Injection", () => {
  it("computes per-round & overall averages ignoring unsubmitted drafts and ranks deterministically", () => {
    const aEval = computeRoundAverages([
      { roundNumber: 1, overallScore: 8, submittedAt: "2026-12-01T10:00:00Z" },
      { roundNumber: 2, overallScore: 9, submittedAt: "2026-12-02T10:00:00Z" },
      { roundNumber: 2, overallScore: 1, submittedAt: null }, // ignored draft
    ]);
    expect(aEval.roundAverages).toEqual({ 1: 8, 2: 9 });
    expect(aEval.overallAvg).toBe(8.5);

    const bEval = computeRoundAverages([
      { roundNumber: 1, overallScore: 9, submittedAt: "2026-12-01T10:00:00Z" },
      { roundNumber: 2, overallScore: 8, submittedAt: "2026-12-02T10:00:00Z" },
    ]);
    expect(bEval.overallAvg).toBe(8.5);

    // Same overallAvg (8.5), but A has higher final round (R2: 9 vs 8)
    const entries = [
      {
        applicationId: "app-unscored",
        overallAvg: null,
        roundAverages: {},
        manualTiebreakRank: 1,
        submittedAtMs: 100,
      },
      {
        applicationId: "app-b",
        overallAvg: bEval.overallAvg,
        roundAverages: bEval.roundAverages,
        manualTiebreakRank: 1,
        submittedAtMs: 100,
      },
      {
        applicationId: "app-a",
        overallAvg: aEval.overallAvg,
        roundAverages: aEval.roundAverages,
        manualTiebreakRank: 2,
        submittedAtMs: 200,
      },
      {
        applicationId: "app-a-tie-better",
        overallAvg: 8.5,
        roundAverages: { 1: 8, 2: 9 },
        manualTiebreakRank: 1,
        submittedAtMs: 500,
      },
      {
        applicationId: "app-a-earlier-sub",
        overallAvg: 8.5,
        roundAverages: { 1: 8, 2: 9 },
        manualTiebreakRank: 2,
        submittedAtMs: 150,
      },
    ];

    entries.sort((x, y) => compareLeaderboardEntries(x, y, [2, 1]));
    expect(entries.map((e) => e.applicationId)).toEqual([
      "app-a-tie-better", // overall 8.5, R2=9, tiebreak=1
      "app-a-earlier-sub", // overall 8.5, R2=9, tiebreak=2, sub=150
      "app-a", // overall 8.5, R2=9, tiebreak=2, sub=200
      "app-b", // overall 8.5, R2=8
      "app-unscored", // null overall always last
    ]);
  });

  it("computes per-position funnel counts and demographic breakdowns excluding drafts", () => {
    const summary = computeDriveFunnel(
      [
        {
          positionId: "p1",
          status: "DRAFT",
          currentRoundNumber: 1,
          campus: "RR",
          branch: "CSE",
          semester: 3,
        },
        {
          positionId: "p1",
          status: "SUBMITTED",
          currentRoundNumber: 1,
          campus: "RR",
          branch: "CSE",
          semester: 3,
        },
        {
          positionId: "p1",
          status: "SHORTLISTED",
          currentRoundNumber: 2,
          campus: "EC",
          branch: "ECE",
          semester: 5,
        },
        {
          positionId: "p1",
          status: "ACCEPTED",
          currentRoundNumber: 2,
          campus: "RR",
          branch: "CSE",
          semester: 3,
        },
        {
          positionId: "p1",
          status: "WITHDRAWN",
          currentRoundNumber: 1,
          campus: "EC",
          branch: "EEE",
          semester: 1,
        },
      ],
      [{ id: "p1", title: "ML Lead", seats: 2 }],
    );

    expect(summary.totalNonDraft).toBe(4);
    expect(summary.positions[0]).toEqual({
      positionId: "p1",
      title: "ML Lead",
      seats: 2,
      applied: 4,
      shortlisted: 2,
      offered: 1,
      accepted: 1,
      waitlisted: 0,
      rejected: 0,
      withdrawn: 1,
    });
    expect(summary.byCampus).toEqual([
      { label: "EC", count: 2 },
      { label: "RR", count: 2 },
    ]);
    expect(summary.bySemester.map((s) => s.label)).toEqual(["1", "3", "5"]);
  });

  it("enforces dual-role offer acceptance policy, expiry, and bulk mutability guards", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const future = new Date("2026-12-20T12:00:00Z");
    const past = new Date("2026-12-10T12:00:00Z");

    const pickOne = resolveOfferAcceptancePlan({
      targetApp: { id: "a1", status: "OFFERED", offerExpiresAt: future },
      siblingDriveOffers: [
        { id: "a1", status: "OFFERED", offerExpiresAt: future },
        { id: "a2", status: "OFFERED", offerExpiresAt: future },
        { id: "a3", status: "WAITLISTED", offerExpiresAt: null },
      ],
      dualRoleOfferPolicy: "PICK_ONE",
      now,
    });
    expect(pickOne.ok).toBe(true);
    expect(pickOne.siblingOfferIdsToAutoDecline).toEqual(["a2"]);

    const allowMultiple = resolveOfferAcceptancePlan({
      targetApp: { id: "a1", status: "OFFERED", offerExpiresAt: future },
      siblingDriveOffers: [
        { id: "a1", status: "OFFERED", offerExpiresAt: future },
        { id: "a2", status: "OFFERED", offerExpiresAt: future },
      ],
      dualRoleOfferPolicy: "ALLOW_MULTIPLE",
      now,
    });
    expect(allowMultiple.ok).toBe(true);
    expect(allowMultiple.siblingOfferIdsToAutoDecline).toEqual([]);

    const expired = resolveOfferAcceptancePlan({
      targetApp: { id: "a1", status: "OFFERED", offerExpiresAt: past },
      siblingDriveOffers: [],
      dualRoleOfferPolicy: "PICK_ONE",
      now,
    });
    expect(expired.ok).toBe(false);
    expect(expired.error).toContain("expired");

    expect(isBulkDecisionMutable("DRAFT")).toBe(false);
    expect(isBulkDecisionMutable("WITHDRAWN")).toBe(false);
    expect(isBulkDecisionMutable("ACCEPTED")).toBe(false);
    expect(isBulkDecisionMutable("SUBMITTED")).toBe(true);
    expect(isBulkDecisionMutable("SHORTLISTED")).toBe(true);
  });

  it("neutralizes spreadsheet formula injection triggers and formats RFC 4180 CSV", () => {
    expect(neutralizeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(neutralizeCsvCell("+1234")).toBe("'+1234");
    expect(neutralizeCsvCell("-1+1")).toBe("'-1+1");
    expect(neutralizeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(neutralizeCsvCell("   =1+1")).toBe("'   =1+1");
    expect(neutralizeCsvCell("\t=evil")).toBe("'\t=evil");
    expect(neutralizeCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    expect(neutralizeCsvCell(["ML", "Web"])).toBe("ML; Web");

    const csv = buildCsvString(
      ["Name", "Bio"],
      [
        ["Asha", "=IMPORTXML(...)"],
        ["Rohan, Jr.", 'Said "Hi"\nLine2'],
      ],
    );
    expect(csv).toBe(
      'Name,Bio\r\nAsha,\'=IMPORTXML(...)\r\n"Rohan, Jr.","Said ""Hi""\nLine2"',
    );
  });
});
