"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  drawQuestionSetAction,
  flagConflictOfInterestAction,
  regenerateQuestionSetAction,
  submitEvaluationAction,
} from "@/actions/interviews";
import type { DrawnQuestionSnapshotItem, QuestionRecipe } from "@/db/schema";
import { JITSI_MODERATOR_HINT } from "@/lib/recruitment/jitsi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface CockpitFormAnswer {
  fieldId: string;
  label: string;
  fieldType: string;
  value: unknown;
}

export interface CockpitPriorEvaluation {
  roundNumber: number;
  roundName: string;
  evaluatorName: string;
  overallScore: number;
  verdict: string;
  privateComments: string | null;
}

export interface CockpitSiblingEvaluation {
  evaluatorName: string;
  overallScore: number;
  verdict: string;
  privateComments: string | null;
  submittedAtIso: string;
}

export interface LiveCockpitProps {
  clubSlug: string;
  clubName: string;
  applicationId: string;
  appStatus: string;
  driveTitle: string;
  positionTitle: string;
  domainName: string;
  round: {
    id: string;
    roundNumber: number;
    name: string;
    mode: string;
    recipe: QuestionRecipe;
  };
  candidate: {
    isAnonymousMasked: boolean;
    displayName: string;
    srn: string | null;
    email: string | null;
    phone: string | null;
    campus: string;
    branch: string;
    semester: number;
  };
  activeSlot: {
    id: string;
    mode: string;
    startsAtIso: string;
    endsAtIso: string;
    venueRoom: string | null;
    meetingUrl: string | null;
    isJitsi: boolean;
    status: string;
    interviewerName: string;
  } | null;
  formAnswers: CockpitFormAnswer[];
  priorEvaluations: CockpitPriorEvaluation[];
  initialDrawnSet: {
    id: string;
    drawVersion: number;
    seed: string;
    shortageWarning: string | null;
    questionsSnapshotJson: DrawnQuestionSnapshotItem[];
    regenerateReason: string | null;
    createdAt: string;
  } | null;
  myEvaluation: {
    overallScore: number;
    verdict: "PASS" | "FAIL";
    questionNotesJson: Record<string, { score?: number; note?: string }>;
    privateComments: string | null;
    submittedAtIso: string | null;
    isLocked: boolean;
  } | null;
  siblingSummary: {
    canReveal: boolean;
    hiddenCount: number;
    revealed: CockpitSiblingEvaluation[];
  };
}

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderAnswerValue(value: unknown, fieldType: string) {
  if (value === null || value === undefined || value === "") {
    return <span className="italic text-slate-400">No response</span>;
  }
  if (Array.isArray(value)) {
    return value.length > 0 ? value.join(", ") : "None selected";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  const str = String(value);
  if (
    (fieldType === "URL" || str.startsWith("https://")) &&
    str.startsWith("https://")
  ) {
    return (
      <a
        href={str}
        target="_blank"
        rel="noreferrer"
        className="break-all font-medium text-blue-600 hover:underline dark:text-blue-400"
      >
        {str}
      </a>
    );
  }
  return <span className="whitespace-pre-wrap">{str}</span>;
}

export function LiveCockpit({
  clubSlug,
  clubName,
  applicationId,
  appStatus,
  driveTitle,
  positionTitle,
  domainName,
  round,
  candidate,
  activeSlot,
  formAnswers,
  priorEvaluations,
  initialDrawnSet,
  myEvaluation,
  siblingSummary,
}: LiveCockpitProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Non-blocking interview stopwatch
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!timerRunning) return;
    const handle = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(handle);
  }, [timerRunning]);

  // Question set state
  const [drawnSet, setDrawnSet] = useState(initialDrawnSet);
  const [showRegen, setShowRegen] = useState(false);
  const [regenReason, setRegenReason] = useState("");

  // Evaluation scorecard state
  const [overallScore, setOverallScore] = useState<number>(
    myEvaluation?.overallScore ?? 7,
  );
  const [verdict, setVerdict] = useState<"PASS" | "FAIL">(
    myEvaluation?.verdict ?? "PASS",
  );
  const [questionNotes, setQuestionNotes] = useState<
    Record<string, { score?: number; note?: string }>
  >(myEvaluation?.questionNotesJson ?? {});
  const [privateComments, setPrivateComments] = useState(
    myEvaluation?.privateComments ?? "",
  );
  const [isLocked, setIsLocked] = useState(myEvaluation?.isLocked ?? false);

  // COI recusal state
  const [showCoiForm, setShowCoiForm] = useState(false);
  const [coiReason, setCoiReason] = useState("");

  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function handleDrawQuestions() {
    setFeedback(null);
    startTransition(async () => {
      const res = await drawQuestionSetAction({
        clubSlug,
        applicationId,
        roundId: round.id,
      });
      if (!res.ok || !res.drawnSet) {
        setFeedback({
          ok: false,
          message: res.error ?? "Failed to draw questions.",
        });
        return;
      }
      setDrawnSet(res.drawnSet);
      router.refresh();
    });
  }

  function handleRegenerate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await regenerateQuestionSetAction({
        clubSlug,
        applicationId,
        roundId: round.id,
        reason: regenReason,
      });
      if (!res.ok || !res.drawnSet) {
        setFeedback({
          ok: false,
          message: res.error ?? "Failed to regenerate question set.",
        });
        return;
      }
      setDrawnSet(res.drawnSet);
      setShowRegen(false);
      setRegenReason("");
      setFeedback({ ok: true, message: res.message ?? "Regenerated." });
      router.refresh();
    });
  }

  function updateQuestionNote(
    questionId: string,
    patch: { score?: number; note?: string },
  ) {
    setQuestionNotes((prev) => ({
      ...prev,
      [questionId]: {
        ...prev[questionId],
        ...patch,
      },
    }));
  }

  function handleSubmitEvaluation(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await submitEvaluationAction({
        clubSlug,
        applicationId,
        roundId: round.id,
        overallScore,
        verdict,
        questionNotes,
        privateComments,
      });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Failed to submit evaluation.",
        });
        return;
      }
      setIsLocked(true);
      setFeedback({ ok: true, message: res.message ?? "Submitted." });
      router.refresh();
    });
  }

  function handleFlagCoi(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await flagConflictOfInterestAction({
        clubSlug,
        applicationId,
        roundId: round.id,
        reason: coiReason,
      });
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to flag COI." });
        return;
      }
      router.push(`/club/${clubSlug}/interviews`);
      router.refresh();
    });
  }

  const diffVariant = (d: "EASY" | "MEDIUM" | "HARD") =>
    d === "EASY" ? "success" : d === "HARD" ? "destructive" : "warning";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={`/club/${clubSlug}/interviews`}
            className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            &larr; Back to My Interviews
          </Link>
          <h1 className="mt-1 text-xl font-bold">
            Live Interview Cockpit · R{round.roundNumber}: {round.name}
          </h1>
          <p className="text-xs text-slate-500">
            {clubName} · {driveTitle} · {domainName} / {positionTitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-800 dark:bg-slate-900">
            <span className="font-mono font-semibold">
              {formatTimer(elapsedSeconds)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setTimerRunning((r) => !r)}
            >
              {timerRunning ? "Pause" : "Start Timer"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setTimerRunning(false);
                setElapsedSeconds(0);
              }}
            >
              Reset
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowCoiForm((v) => !v)}
            disabled={isPending}
          >
            Flag COI / Recuse
          </Button>
        </div>
      </div>

      {showCoiForm && (
        <Card className="border-red-300 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/30">
          <form onSubmit={handleFlagCoi} className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-red-900 dark:text-red-200">
                Recuse Yourself (Conflict of Interest)
              </h2>
              <p className="text-xs text-red-700 dark:text-red-300">
                Flagging a COI permanently hides this candidate from your
                cockpit, cancels your scheduled slot, and alerts the Domain
                Lead to reassign.
              </p>
            </div>
            <Input
              required
              minLength={5}
              maxLength={500}
              value={coiReason}
              onChange={(e) => setCoiReason(e.target.value)}
              placeholder="Explain relationship / conflict (e.g. roommate, project partner)..."
            />
            <div className="flex gap-2">
              <Button type="submit" size="sm" variant="destructive" disabled={isPending}>
                Confirm COI Recusal
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowCoiForm(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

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

      {/* 50 / 50 Split Cockpit */}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        {/* LEFT PANE: Candidate Dossier, Slot, Prior Rounds, Answers */}
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">
                    {candidate.displayName}
                  </h2>
                  {candidate.isAnonymousMasked && (
                    <Badge variant="warning">Anonymous R1</Badge>
                  )}
                  <Badge variant="outline">{appStatus}</Badge>
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {candidate.campus} Campus · {candidate.branch} · Semester{" "}
                  {candidate.semester}
                </p>
                {!candidate.isAnonymousMasked && (
                  <p className="mt-1 text-xs text-slate-500">
                    SRN: <span className="font-mono">{candidate.srn}</span> ·{" "}
                    {candidate.email}
                    {candidate.phone ? ` · ${candidate.phone}` : ""}
                  </p>
                )}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold">Scheduled Interview Slot</h3>
            {activeSlot ? (
              <div className="mt-2 space-y-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      activeSlot.status === "RESCHEDULE_REQUESTED"
                        ? "warning"
                        : activeSlot.status === "COMPLETED"
                          ? "success"
                          : "default"
                    }
                  >
                    {activeSlot.status}
                  </Badge>
                  <Badge variant="outline">{activeSlot.mode}</Badge>
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {new Date(activeSlot.startsAtIso).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    IST · Panelist: {activeSlot.interviewerName}
                  </span>
                </div>

                {activeSlot.meetingUrl && (
                  <div className="space-y-1">
                    <a
                      href={activeSlot.meetingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      Join Meeting &rarr;
                    </a>
                    {activeSlot.isJitsi && (
                      <p className="text-xs text-slate-500">
                        {JITSI_MODERATOR_HINT}
                      </p>
                    )}
                  </div>
                )}

                {activeSlot.venueRoom && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Venue / Room: <strong>{activeSlot.venueRoom}</strong>
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                No active slot allotted for this round. You can allot one from
                the{" "}
                <Link
                  href={`/club/${clubSlug}/interviews`}
                  className="text-blue-600 hover:underline"
                >
                  My Interviews queue
                </Link>
                .
              </p>
            )}
          </Card>

          {priorEvaluations.length > 0 && (
            <Card className="p-5">
              <h3 className="text-sm font-semibold">Prior Round Evaluations</h3>
              <div className="mt-3 space-y-2">
                {priorEvaluations.map((pe, idx) => (
                  <div
                    key={`${pe.roundNumber}-${idx}`}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        R{pe.roundNumber}: {pe.roundName} ({pe.evaluatorName})
                      </span>
                      <Badge
                        variant={
                          pe.verdict === "PASS" ? "success" : "destructive"
                        }
                      >
                        {pe.overallScore}/10 · {pe.verdict}
                      </Badge>
                    </div>
                    {pe.privateComments && (
                      <p className="mt-1.5 whitespace-pre-wrap text-slate-600 dark:text-slate-300">
                        {pe.privateComments}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="p-5">
            <h3 className="text-sm font-semibold">Application Form Responses</h3>
            {formAnswers.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No custom form fields were recorded for this application.
              </p>
            ) : (
              <dl className="mt-3 space-y-3">
                {formAnswers.map((ans) => (
                  <div
                    key={ans.fieldId}
                    className="border-b border-slate-100 pb-2.5 last:border-b-0 dark:border-slate-800"
                  >
                    <dt className="text-xs font-medium text-slate-500">
                      {ans.label}
                    </dt>
                    <dd className="mt-1 text-sm">
                      {renderAnswerValue(ans.value, ans.fieldType)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>
        </div>

        {/* RIGHT PANE: Deterministic Question Set + Blind Scorecard */}
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">
                  Deterministic Question Set
                </h3>
                <p className="text-xs text-slate-500">
                  Recipe: {round.recipe.easy} Easy · {round.recipe.medium}{" "}
                  Medium · {round.recipe.hard} Hard
                  {round.recipe.tags && round.recipe.tags.length > 0
                    ? ` · Tags: ${round.recipe.tags.join(", ")}`
                    : ""}
                </p>
              </div>

              {drawnSet && (
                <div className="flex items-center gap-2">
                  <Badge variant="outline">v{drawnSet.drawVersion}</Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowRegen((v) => !v)}
                    disabled={isPending}
                  >
                    Regenerate Set
                  </Button>
                </div>
              )}
            </div>

            {!drawnSet ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-5 text-center dark:border-slate-700">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Draw a reproducible, HMAC-seeded question set from the domain
                  bank. Once drawn, the snapshot stays locked across refreshes.
                </p>
                <Button
                  type="button"
                  className="mt-3"
                  onClick={handleDrawQuestions}
                  disabled={isPending}
                >
                  {isPending ? "Drawing..." : "Draw Random Question Set"}
                </Button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <p className="text-[11px] font-mono text-slate-400">
                  Audit Seed: {drawnSet.seed.slice(0, 16)}...
                  {drawnSet.regenerateReason
                    ? ` · Regenerated: "${drawnSet.regenerateReason}"`
                    : ""}
                </p>

                {drawnSet.shortageWarning && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    {drawnSet.shortageWarning}
                  </div>
                )}

                {showRegen && (
                  <form
                    onSubmit={handleRegenerate}
                    className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <Label htmlFor="regen-reason">
                      Mandatory Audit Reason (min 5 chars)
                    </Label>
                    <Input
                      id="regen-reason"
                      required
                      minLength={5}
                      maxLength={500}
                      value={regenReason}
                      onChange={(e) => setRegenReason(e.target.value)}
                      placeholder="e.g. Candidate already interviewed with similar questions"
                    />
                    <div className="flex gap-2">
                      <Button type="submit" size="sm" disabled={isPending}>
                        {isPending ? "Regenerating..." : "Confirm New Set"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowRegen(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {drawnSet.questionsSnapshotJson.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No active questions were found in this domain&apos;s bank.
                    Add questions in Question Bank or evaluate directly below.
                  </p>
                ) : (
                  drawnSet.questionsSnapshotJson.map((q, idx) => {
                    const currentNote = questionNotes[q.questionId] ?? {};
                    return (
                      <div
                        key={q.questionId}
                        className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-500">
                              Q{idx + 1}
                            </span>
                            <Badge variant={diffVariant(q.difficulty)}>
                              {q.difficulty}
                            </Badge>
                            {q.tags.map((t) => (
                              <span
                                key={t}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                              >
                                #{t}
                              </span>
                            ))}
                          </div>

                          <div className="flex items-center gap-1.5 text-xs">
                            <span>Score:</span>
                            <Input
                              type="number"
                              min={0}
                              max={10}
                              disabled={isLocked}
                              value={currentNote.score ?? ""}
                              onChange={(e) =>
                                updateQuestionNote(q.questionId, {
                                  score:
                                    e.target.value === ""
                                      ? undefined
                                      : Number(e.target.value),
                                })
                              }
                              className="h-7 w-16 text-xs"
                              placeholder="0-10"
                            />
                          </div>
                        </div>

                        <p className="mt-2 whitespace-pre-wrap text-sm font-medium">
                          {q.prompt}
                        </p>

                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                            Show Reference Answer
                          </summary>
                          <p className="mt-1.5 whitespace-pre-wrap rounded bg-slate-50 p-2.5 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                            {q.referenceAnswer}
                          </p>
                        </details>

                        <Input
                          disabled={isLocked}
                          value={currentNote.note ?? ""}
                          onChange={(e) =>
                            updateQuestionNote(q.questionId, {
                              note: e.target.value,
                            })
                          }
                          placeholder="Live notes for this question..."
                          className="mt-2 h-8 text-xs"
                        />
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold">Evaluation Scorecard</h3>
              {isLocked && <Badge variant="success">Submitted &amp; Locked</Badge>}
            </div>

            {isLocked ? (
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">
                    Overall Score: {overallScore}/10
                  </span>
                  <Badge variant={verdict === "PASS" ? "success" : "destructive"}>
                    {verdict}
                  </Badge>
                </div>
                {privateComments && (
                  <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    {privateComments}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmitEvaluation} className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <Label>Overall Score (1–10)</Label>
                  <div className="grid grid-cols-10 gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setOverallScore(num)}
                        className={`h-9 rounded-lg border text-sm font-semibold transition ${
                          overallScore === num
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-300 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Round Verdict</Label>
                  <div className="flex gap-3">
                    {(["PASS", "FAIL"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setVerdict(v)}
                        className={`flex-1 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                          verdict === v
                            ? v === "PASS"
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-red-600 bg-red-600 text-white"
                            : "border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="private-comments">
                    Private Interviewer Comments (never visible to applicants)
                  </Label>
                  <textarea
                    id="private-comments"
                    rows={3}
                    maxLength={4000}
                    value={privateComments}
                    onChange={(e) => setPrivateComments(e.target.value)}
                    placeholder="Strengths, gaps, culture fit, recommendation..."
                    className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <Button type="submit" className="w-full" disabled={isPending}>
                  {isPending ? "Submitting..." : "Submit & Lock Evaluation"}
                </Button>
              </form>
            )}
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold">Blind Panelist Scores</h3>
            {!siblingSummary.canReveal ? (
              <p className="mt-2 text-xs text-slate-500">
                {siblingSummary.hiddenCount > 0
                  ? `${siblingSummary.hiddenCount} other panelist evaluation(s) submitted — submit your scorecard above to reveal them.`
                  : "Other panelists' scores remain hidden until you submit your own evaluation."}
              </p>
            ) : siblingSummary.revealed.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No other panelist has submitted an evaluation for this round
                yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {siblingSummary.revealed.map((s, idx) => (
                  <div
                    key={`${s.evaluatorName}-${idx}`}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{s.evaluatorName}</span>
                      <Badge
                        variant={
                          s.verdict === "PASS" ? "success" : "destructive"
                        }
                      >
                        {s.overallScore}/10 · {s.verdict}
                      </Badge>
                    </div>
                    {s.privateComments && (
                      <p className="mt-1.5 whitespace-pre-wrap text-slate-600 dark:text-slate-300">
                        {s.privateComments}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
