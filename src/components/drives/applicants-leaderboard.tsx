"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  bulkDecisionAction,
  exportContactsForClipboardAction,
  reopenEvaluationAction,
  setManualTiebreakAction,
} from "@/actions/decisions";
import type { DriveFunnelSummary } from "@/lib/recruitment/leaderboard";
import { isBulkDecisionMutable } from "@/lib/recruitment/offers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export interface LeaderboardEvalItem {
  evaluationId: string;
  roundId: string;
  roundNumber: number;
  roundName: string;
  evaluatorName: string;
  overallScore: number;
  verdict: string;
  privateComments: string | null;
  submittedAtIso: string;
  reopenedAtIso: string | null;
  reopenReason: string | null;
}

export interface LeaderboardRow {
  rank: number;
  applicationId: string;
  positionId: string;
  positionTitle: string;
  domainName: string;
  status: string;
  currentRoundId: string | null;
  currentRoundLabel: string;
  candidateLabel: string;
  candidateSubline: string;
  isAnonymousMasked: boolean;
  overallAvg: number | null;
  roundAverages: Record<number, number>;
  manualTiebreakRank: number | null;
  submittedAtIso: string | null;
  offerExpiresAtIso: string | null;
  evaluations: LeaderboardEvalItem[];
  canDecide: boolean;
  canReopen: boolean;
}

interface ApplicantsLeaderboardProps {
  clubId: string;
  clubSlug: string;
  driveId: string;
  driveTitle: string;
  driveStatus: string;
  roundNumbers: number[];
  positions: Array<{ id: string; title: string; domainName: string }>;
  rows: LeaderboardRow[];
  funnel: DriveFunnelSummary;
  canExport: boolean;
  canDecideAny: boolean;
}

const STATUS_BADGE = (status: string) => {
  if (status === "ACCEPTED" || status === "OFFERED") return "success" as const;
  if (status === "REJECTED" || status === "DECLINED")
    return "destructive" as const;
  if (status === "WAITLISTED" || status === "WITHDRAWN")
    return "warning" as const;
  return "default" as const;
};

export function ApplicantsLeaderboard({
  clubId,
  clubSlug,
  driveId,
  driveTitle,
  driveStatus,
  roundNumbers,
  positions,
  rows,
  funnel,
  canExport,
  canDecideAny,
}: ApplicantsLeaderboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [posFilter, setPosFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [advanceOnShortlist, setAdvanceOnShortlist] = useState(true);
  const [offerExpiryLocal, setOfferExpiryLocal] = useState("");
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
  const [reopeningEvalId, setReopeningEvalId] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState("");
  const [tiebreakDrafts, setTiebreakDrafts] = useState<Record<string, string>>(
    {},
  );
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const visible = rows.filter((r) => {
    if (posFilter !== "ALL" && r.positionId !== posFilter) return false;
    if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = [
        r.candidateLabel,
        r.candidateSubline,
        r.positionTitle,
        r.domainName,
        r.status,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const mutableVisibleIds = visible
    .filter((r) => r.canDecide && isBulkDecisionMutable(r.status))
    .map((r) => r.applicationId);

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    const allSelected =
      mutableVisibleIds.length > 0 &&
      mutableVisibleIds.every((id) => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(mutableVisibleIds));
    }
  }

  function runBulkDecision(
    decision: "SHORTLIST" | "WAITLIST" | "REJECT" | "OFFER",
  ) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      setFeedback({ ok: false, message: "Select at least one application." });
      return;
    }

    let offerExpiresAtIso: string | null = null;
    if (decision === "OFFER" && offerExpiryLocal.trim()) {
      const dt = new Date(offerExpiryLocal);
      if (Number.isNaN(dt.getTime())) {
        setFeedback({ ok: false, message: "Invalid offer expiry date/time." });
        return;
      }
      offerExpiresAtIso = dt.toISOString();
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await bulkDecisionAction({
        clubId,
        clubSlug,
        driveId,
        applicationIds: ids,
        decision,
        advanceToNextRound: decision === "SHORTLIST" && advanceOnShortlist,
        offerExpiresAtIso,
      });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Bulk decision failed.",
        });
        return;
      }
      setSelectedIds(new Set());
      setFeedback({ ok: true, message: res.message ?? "Updated." });
      router.refresh();
    });
  }

  function handleSaveTiebreak(applicationId: string, current: number | null) {
    const raw =
      tiebreakDrafts[applicationId] ??
      (current !== null ? String(current) : "");
    const trimmed = raw.trim();
    const rank = trimmed === "" ? null : Number(trimmed);

    setFeedback(null);
    startTransition(async () => {
      const res = await setManualTiebreakAction({
        clubId,
        clubSlug,
        driveId,
        applicationId,
        rank,
      });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Failed to update tie-break rank.",
        });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Saved." });
      router.refresh();
    });
  }

  function handleReopenEvaluation(e: React.FormEvent, evaluationId: string) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await reopenEvaluationAction({
        clubId,
        clubSlug,
        driveId,
        evaluationId,
        reason: reopenReason,
      });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Failed to reopen scorecard.",
        });
        return;
      }
      setReopeningEvalId(null);
      setReopenReason("");
      setFeedback({ ok: true, message: res.message ?? "Scorecard reopened." });
      router.refresh();
    });
  }

  function handleCopyContacts(mode: "EMAILS" | "PHONES") {
    setFeedback(null);
    startTransition(async () => {
      const res = await exportContactsForClipboardAction({
        clubId,
        driveId,
        positionId: posFilter,
        status: statusFilter,
        mode,
      });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Failed to export contacts.",
        });
        return;
      }
      try {
        await navigator.clipboard.writeText(res.text ?? "");
        setFeedback({
          ok: true,
          message: `Copied ${res.count ?? 0} ${mode.toLowerCase()} to clipboard (logged in Audit Log).`,
        });
      } catch {
        setFeedback({
          ok: true,
          message: `${res.count ?? 0} ${mode.toLowerCase()} prepared: ${(res.text ?? "").slice(0, 200)}`,
        });
      }
    });
  }

  const csvHref = `/api/export/csv?clubId=${encodeURIComponent(clubId)}&driveId=${encodeURIComponent(driveId)}&positionId=${encodeURIComponent(posFilter)}&status=${encodeURIComponent(statusFilter)}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href={`/club/${clubSlug}/drives`}
            className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            &larr; Back to Recruitment Drives
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">
              Applicants Leaderboard &amp; Decisions
            </h1>
            <Badge variant="outline">{driveStatus}</Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {driveTitle} · Deterministic tie-breakers (Overall &rarr; Final Round
            &rarr; Earlier Rounds &rarr; Manual Tie-Break &rarr; Submission Time).
          </p>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <a href={csvHref}>
              <Button size="sm" variant="outline">
                Download CSV
              </Button>
            </a>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={() => handleCopyContacts("EMAILS")}
            >
              Copy Emails
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending}
              onClick={() => handleCopyContacts("PHONES")}
            >
              Copy Phones
            </Button>
          </div>
        )}
      </div>

      {/* Funnel Analytics & Demographic Breakdowns */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              Per-Role Funnel ({funnel.totalNonDraft} non-draft submissions)
            </h2>
          </div>
          <div className="mt-3 space-y-3">
            {funnel.positions.map((p) => {
              const denom = Math.max(p.applied, 1);
              const shortPct = Math.round((p.shortlisted / denom) * 100);
              const acceptPct = Math.round((p.accepted / denom) * 100);
              return (
                <div key={p.positionId} className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {p.title} ({p.accepted}/{p.seats} seats filled)
                    </span>
                    <span className="text-slate-500">
                      Applied: {p.applied} · Shortlisted: {p.shortlisted} ·
                      Offered: {p.offered} · Accepted: {p.accepted} · Waitlist:{" "}
                      {p.waitlisted} · Rejected: {p.rejected}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="flex h-full"
                      style={{ width: `${Math.min(100, shortPct)}%` }}
                    >
                      <div
                        className="h-full bg-emerald-600"
                        style={{
                          width: `${shortPct > 0 ? Math.round((acceptPct / shortPct) * 100) : 0}%`,
                        }}
                      />
                      <div className="h-full flex-1 bg-blue-500" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="space-y-3 p-4 text-xs">
          <h2 className="text-sm font-semibold">Cohort Breakdown</h2>
          <div>
            <p className="font-medium text-slate-500">Campus</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {funnel.byCampus.map((c) => (
                <Badge key={c.label} variant="outline">
                  {c.label}: {c.count}
                </Badge>
              ))}
            </div>
          </div>
          <div>
            <p className="font-medium text-slate-500">Branch</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {funnel.byBranch.map((b) => (
                <Badge key={b.label} variant="outline">
                  {b.label}: {b.count}
                </Badge>
              ))}
            </div>
          </div>
          <div>
            <p className="font-medium text-slate-500">Semester</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {funnel.bySemester.map((s) => (
                <Badge key={s.label} variant="outline">
                  Sem {s.label}: {s.count}
                </Badge>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Filters & Bulk Decisions */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={posFilter}
              onChange={(e) => setPosFilter(e.target.value)}
              aria-label="Filter by position"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">All Permitted Roles</option>
              {positions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.domainName} — {p.title}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="SHORTLISTED">SHORTLISTED</option>
              <option value="WAITLISTED">WAITLISTED</option>
              <option value="OFFERED">OFFERED</option>
              <option value="ACCEPTED">ACCEPTED</option>
              <option value="DECLINED">DECLINED</option>
              <option value="REJECTED">REJECTED</option>
              <option value="WITHDRAWN">WITHDRAWN</option>
            </select>
          </div>

          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate, SRN, role..."
            className="h-9 w-64 text-xs"
          />
        </div>

        {canDecideAny && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={toggleAllVisible}
              >
                {mutableVisibleIds.length > 0 &&
                mutableVisibleIds.every((id) => selectedIds.has(id))
                  ? "Unselect All"
                  : `Select Mutable (${mutableVisibleIds.length})`}
              </Button>
              <span className="text-slate-500">
                {selectedIds.size} selected
              </span>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={advanceOnShortlist}
                  onChange={(e) => setAdvanceOnShortlist(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                <span>Advance to next round on Shortlist</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={isPending || selectedIds.size === 0}
                onClick={() => runBulkDecision("SHORTLIST")}
              >
                Shortlist
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending || selectedIds.size === 0}
                onClick={() => runBulkDecision("WAITLIST")}
              >
                Waitlist
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={isPending || selectedIds.size === 0}
                onClick={() => runBulkDecision("REJECT")}
              >
                Reject
              </Button>
              <div className="flex items-center gap-1.5">
                <Input
                  type="datetime-local"
                  title="Optional offer expiry"
                  value={offerExpiryLocal}
                  onChange={(e) => setOfferExpiryLocal(e.target.value)}
                  className="h-8 w-44 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending || selectedIds.size === 0}
                  onClick={() => runBulkDecision("OFFER")}
                >
                  Issue Offer
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-2.5 text-sm ${
            feedback.ok
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Ranked Table */}
      <Card className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <tr>
              {canDecideAny && <th className="p-3 w-8">Sel</th>}
              <th className="p-3">Rank</th>
              <th className="p-3">Candidate</th>
              <th className="p-3">Role / Stage</th>
              {roundNumbers.map((rn) => (
                <th key={rn} className="p-3 text-right">
                  R{rn}
                </th>
              ))}
              <th className="p-3 text-right">Overall</th>
              <th className="p-3">Tie-Break</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {visible.length === 0 ? (
              <tr>
                <td
                  colSpan={8 + roundNumbers.length + (canDecideAny ? 1 : 0)}
                  className="p-8 text-center text-sm text-slate-500"
                >
                  No applications match your filters.
                </td>
              </tr>
            ) : (
              visible.map((row) => {
                const mutable = row.canDecide && isBulkDecisionMutable(row.status);
                const isExpanded = expandedAppId === row.applicationId;

                return (
                  <tr key={row.applicationId} className="align-top">
                    {canDecideAny && (
                      <td className="p-3">
                        <input
                          type="checkbox"
                          disabled={!mutable}
                          checked={selectedIds.has(row.applicationId)}
                          onChange={() => toggleOne(row.applicationId)}
                          aria-label={`Select ${row.candidateLabel}`}
                          className="h-4 w-4 rounded border-slate-300 disabled:opacity-40"
                        />
                      </td>
                    )}
                    <td className="p-3 font-mono font-semibold">#{row.rank}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span>{row.candidateLabel}</span>
                        {row.isAnonymousMasked && (
                          <Badge variant="warning">Anon R1</Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {row.candidateSubline}
                      </p>

                      {isExpanded && (
                        <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
                          <p className="font-semibold text-slate-700 dark:text-slate-200">
                            Submitted Scorecards ({row.evaluations.length})
                          </p>
                          {row.evaluations.length === 0 ? (
                            <p className="text-slate-500">
                              No submitted evaluations yet.
                            </p>
                          ) : (
                            row.evaluations.map((ev) => (
                              <div
                                key={ev.evaluationId}
                                className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-medium">
                                    R{ev.roundNumber}: {ev.roundName} ·{" "}
                                    {ev.evaluatorName}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <Badge
                                      variant={
                                        ev.verdict === "PASS"
                                          ? "success"
                                          : "destructive"
                                      }
                                    >
                                      {ev.overallScore}/10 · {ev.verdict}
                                    </Badge>
                                    {ev.reopenedAtIso && (
                                      <Badge variant="warning">Reopened</Badge>
                                    )}
                                    {row.canReopen && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={() =>
                                          setReopeningEvalId(
                                            reopeningEvalId === ev.evaluationId
                                              ? null
                                              : ev.evaluationId,
                                          )
                                        }
                                      >
                                        Reopen
                                      </Button>
                                    )}
                                  </div>
                                </div>
                                {ev.privateComments && (
                                  <p className="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">
                                    {ev.privateComments}
                                  </p>
                                )}
                                {ev.reopenReason && (
                                  <p className="mt-1 text-amber-700 dark:text-amber-300">
                                    Reopen note: &ldquo;{ev.reopenReason}&rdquo;
                                  </p>
                                )}
                                {reopeningEvalId === ev.evaluationId && (
                                  <form
                                    onSubmit={(e) =>
                                      handleReopenEvaluation(e, ev.evaluationId)
                                    }
                                    className="mt-2 flex flex-wrap gap-2"
                                  >
                                    <Input
                                      required
                                      minLength={5}
                                      maxLength={500}
                                      value={reopenReason}
                                      onChange={(e) =>
                                        setReopenReason(e.target.value)
                                      }
                                      placeholder="Audit reason to reopen scorecard (min 5 chars)..."
                                      className="h-8 min-w-52 flex-1 text-xs"
                                    />
                                    <Button
                                      type="submit"
                                      size="sm"
                                      disabled={isPending}
                                    >
                                      Confirm Reopen
                                    </Button>
                                  </form>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <p className="font-medium">
                        {row.domainName} / {row.positionTitle}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {row.currentRoundLabel}
                      </p>
                    </td>
                    {roundNumbers.map((rn) => (
                      <td key={rn} className="p-3 text-right font-mono">
                        {row.roundAverages[rn] !== undefined
                          ? row.roundAverages[rn].toFixed(2)
                          : "—"}
                      </td>
                    ))}
                    <td className="p-3 text-right font-mono font-bold">
                      {row.overallAvg !== null
                        ? row.overallAvg.toFixed(2)
                        : "—"}
                    </td>
                    <td className="p-3">
                      {row.canDecide ? (
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            min={1}
                            max={999}
                            value={
                              tiebreakDrafts[row.applicationId] ??
                              (row.manualTiebreakRank !== null
                                ? String(row.manualTiebreakRank)
                                : "")
                            }
                            onChange={(e) =>
                              setTiebreakDrafts((prev) => ({
                                ...prev,
                                [row.applicationId]: e.target.value,
                              }))
                            }
                            className="h-7 w-14 text-xs"
                            placeholder="—"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isPending}
                            onClick={() =>
                              handleSaveTiebreak(
                                row.applicationId,
                                row.manualTiebreakRank,
                              )
                            }
                          >
                            Save
                          </Button>
                        </div>
                      ) : (
                        <span className="font-mono">
                          {row.manualTiebreakRank ?? "—"}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <Badge variant={STATUS_BADGE(row.status)}>
                        {row.status}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setExpandedAppId(
                              isExpanded ? null : row.applicationId,
                            )
                          }
                        >
                          Scorecards ({row.evaluations.length})
                        </Button>
                        {row.currentRoundId && (
                          <Link
                            href={`/club/${clubSlug}/interviews/${row.applicationId}/${row.currentRoundId}`}
                          >
                            <Button size="sm" variant="ghost">
                              Cockpit
                            </Button>
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
