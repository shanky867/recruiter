"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { allotInterviewSlotAction } from "@/actions/interviews";
import { JITSI_MODERATOR_HINT } from "@/lib/recruitment/jitsi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface QueueCandidateRow {
  applicationId: string;
  driveId: string;
  driveTitle: string;
  positionId: string;
  positionTitle: string;
  domainId: string;
  domainName: string;
  roundId: string;
  roundNumber: number;
  roundName: string;
  roundMode: "ASYNC_FORM" | "ONLINE" | "OFFLINE";
  defaultVenue: string | null;
  defaultMeetingUrl: string | null;
  isCurrentRound: boolean;
  appStatus: string;
  candidateLabel: string;
  candidateSubline: string;
  myEvaluationSubmitted: boolean;
  myEvaluationVerdict: string | null;
  myEvaluationScore: number | null;
  activeSlot: {
    id: string;
    interviewerUserId: string;
    interviewerName: string;
    mode: "ONLINE" | "OFFLINE";
    startsAtIso: string;
    endsAtIso: string;
    venueRoom: string | null;
    meetingUrl: string | null;
    isJitsi: boolean;
    status: string;
    rescheduleReason: string | null;
  } | null;
  canScheduleAll: boolean;
}

export interface PanelistOption {
  userId: string;
  fullName: string;
  srn: string | null;
}

interface InterviewerQueueProps {
  clubSlug: string;
  currentUserId: string;
  candidates: QueueCandidateRow[];
  panelists: PanelistOption[];
}

function formatNextWholeHourLocal(): string {
  const d = new Date(Date.now() + 60 * 60_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function InterviewerQueue({
  clubSlug,
  currentUserId,
  candidates,
  panelists,
}: InterviewerQueueProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [onlyCurrentRound, setOnlyCurrentRound] = useState(false);
  const [onlyRescheduleAlerts, setOnlyRescheduleAlerts] = useState(false);
  const [search, setSearch] = useState("");

  const [schedulingKey, setSchedulingKey] = useState<string | null>(null);
  const [slotMode, setSlotMode] = useState<"ONLINE" | "OFFLINE">("ONLINE");
  const [interviewerId, setInterviewerId] = useState(currentUserId);
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [useJitsi, setUseJitsi] = useState(true);
  const [meetingUrl, setMeetingUrl] = useState("");
  const [venueRoom, setVenueRoom] = useState("");
  const [rescheduleNote, setRescheduleNote] = useState("");
  const [slotFeedback, setSlotFeedback] = useState<{
    key: string;
    ok: boolean;
    message: string;
  } | null>(null);

  const rescheduleCount = candidates.filter(
    (c) => c.activeSlot?.status === "RESCHEDULE_REQUESTED",
  ).length;

  function openScheduler(row: QueueCandidateRow) {
    const key = `${row.applicationId}:${row.roundId}`;
    setSchedulingKey(key);
    setSlotMode(row.roundMode === "OFFLINE" ? "OFFLINE" : "ONLINE");
    setInterviewerId(
      row.activeSlot?.interviewerUserId ?? currentUserId,
    );
    setStartsAtLocal(formatNextWholeHourLocal());
    setDurationMinutes(30);
    setUseJitsi(row.roundMode !== "OFFLINE" && !row.defaultMeetingUrl);
    setMeetingUrl(row.defaultMeetingUrl ?? "");
    setVenueRoom(row.defaultVenue ?? "");
    setRescheduleNote("");
    setSlotFeedback(null);
  }

  function handleScheduleSubmit(
    e: React.FormEvent,
    row: QueueCandidateRow,
  ) {
    e.preventDefault();
    const key = `${row.applicationId}:${row.roundId}`;
    setSlotFeedback(null);

    const parsedDate = new Date(startsAtLocal);
    if (Number.isNaN(parsedDate.getTime())) {
      setSlotFeedback({
        key,
        ok: false,
        message: "Please choose a valid start date and time.",
      });
      return;
    }

    startTransition(async () => {
      const res = await allotInterviewSlotAction({
        clubSlug,
        applicationId: row.applicationId,
        roundId: row.roundId,
        interviewerUserId: interviewerId,
        mode: slotMode,
        startsAtIso: parsedDate.toISOString(),
        durationMinutes,
        venueRoom,
        meetingUrl,
        useJitsi,
        rescheduleReason: rescheduleNote,
      });

      if (!res.ok) {
        setSlotFeedback({
          key,
          ok: false,
          message: res.error ?? "Failed to allot slot.",
        });
        return;
      }

      setSlotFeedback({
        key,
        ok: true,
        message: res.message ?? "Slot scheduled.",
      });
      setSchedulingKey(null);
      router.refresh();
    });
  }

  const visible = candidates.filter((c) => {
    if (onlyCurrentRound && !c.isCurrentRound) return false;
    if (
      onlyRescheduleAlerts &&
      c.activeSlot?.status !== "RESCHEDULE_REQUESTED"
    ) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = [
        c.candidateLabel,
        c.candidateSubline,
        c.positionTitle,
        c.domainName,
        c.roundName,
        c.driveTitle,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {rescheduleCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <span>
            <strong>{rescheduleCount}</strong> candidate
            {rescheduleCount === 1 ? " has" : "s have"} requested a slot
            reschedule.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setOnlyRescheduleAlerts((v) => !v)}
          >
            {onlyRescheduleAlerts ? "Show All" : "Filter Reschedule Requests"}
          </Button>
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={onlyCurrentRound}
                onChange={(e) => setOnlyCurrentRound(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Current stage only</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={onlyRescheduleAlerts}
                onChange={(e) => setOnlyRescheduleAlerts(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Reschedule requests ({rescheduleCount})</span>
            </label>
          </div>

          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate, SRN, position, round..."
            className="h-9 w-72 text-sm"
          />
        </div>
      </Card>

      {visible.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          No candidate rounds match your filters yet.
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((row) => {
            const key = `${row.applicationId}:${row.roundId}`;
            const isScheduling = schedulingKey === key;

            return (
              <Card key={key} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{row.candidateLabel}</span>
                      <Badge variant="outline">
                        R{row.roundNumber}: {row.roundName}
                      </Badge>
                      <Badge variant="outline">{row.roundMode}</Badge>
                      {row.isCurrentRound && (
                        <Badge variant="default">Current Stage</Badge>
                      )}
                      {row.myEvaluationSubmitted && (
                        <Badge
                          variant={
                            row.myEvaluationVerdict === "PASS"
                              ? "success"
                              : "destructive"
                          }
                        >
                          Scored {row.myEvaluationScore}/10 ({row.myEvaluationVerdict})
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {row.candidateSubline} · {row.driveTitle} ·{" "}
                      {row.domainName} / {row.positionTitle}
                    </p>

                    {row.activeSlot ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <Badge
                          variant={
                            row.activeSlot.status === "RESCHEDULE_REQUESTED"
                              ? "warning"
                              : row.activeSlot.status === "COMPLETED"
                                ? "success"
                                : "default"
                          }
                        >
                          Slot: {row.activeSlot.status}
                        </Badge>
                        <span>
                          {new Date(row.activeSlot.startsAtIso).toLocaleString(
                            "en-IN",
                            {
                              timeZone: "Asia/Kolkata",
                              dateStyle: "medium",
                              timeStyle: "short",
                            },
                          )}{" "}
                          IST · Panelist: {row.activeSlot.interviewerName}
                        </span>
                        {row.activeSlot.meetingUrl && (
                          <a
                            href={row.activeSlot.meetingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-blue-600 hover:underline"
                          >
                            Join Meeting
                          </a>
                        )}
                        {row.activeSlot.venueRoom && (
                          <span className="text-slate-500">
                            Venue: {row.activeSlot.venueRoom}
                          </span>
                        )}
                        {row.activeSlot.rescheduleReason && (
                          <span className="text-amber-700 dark:text-amber-300">
                            Note: &ldquo;{row.activeSlot.rescheduleReason}&rdquo;
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-slate-400">
                        No active interview slot allotted yet.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        isScheduling
                          ? setSchedulingKey(null)
                          : openScheduler(row)
                      }
                      disabled={isPending}
                    >
                      {isScheduling
                        ? "Close Scheduler"
                        : row.activeSlot
                          ? "Re-allot Slot"
                          : "Allot Slot"}
                    </Button>

                    <Link
                      href={`/club/${clubSlug}/interviews/${row.applicationId}/${row.roundId}`}
                    >
                      <Button size="sm">Open Live Cockpit</Button>
                    </Link>
                  </div>
                </div>

                {slotFeedback && slotFeedback.key === key && (
                  <p
                    className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                      slotFeedback.ok
                        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                        : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
                    }`}
                  >
                    {slotFeedback.message}
                  </p>
                )}

                {isScheduling && (
                  <form
                    onSubmit={(e) => handleScheduleSubmit(e, row)}
                    className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <div className="grid gap-3 md:grid-cols-4">
                      <div className="space-y-1">
                        <Label htmlFor={`mode-${key}`}>Mode</Label>
                        <select
                          id={`mode-${key}`}
                          value={slotMode}
                          onChange={(e) =>
                            setSlotMode(e.target.value as "ONLINE" | "OFFLINE")
                          }
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="ONLINE">ONLINE</option>
                          <option value="OFFLINE">OFFLINE</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor={`start-${key}`}>Start (Local)</Label>
                        <Input
                          id={`start-${key}`}
                          type="datetime-local"
                          required
                          value={startsAtLocal}
                          onChange={(e) => setStartsAtLocal(e.target.value)}
                          className="h-9 text-sm"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor={`dur-${key}`}>Duration (min)</Label>
                        <Input
                          id={`dur-${key}`}
                          type="number"
                          min={5}
                          max={240}
                          required
                          value={durationMinutes}
                          onChange={(e) =>
                            setDurationMinutes(Number(e.target.value) || 30)
                          }
                          className="h-9 text-sm"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor={`panelist-${key}`}>Interviewer</Label>
                        <select
                          id={`panelist-${key}`}
                          value={interviewerId}
                          disabled={!row.canScheduleAll}
                          onChange={(e) => setInterviewerId(e.target.value)}
                          className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
                        >
                          {panelists.map((p) => (
                            <option key={p.userId} value={p.userId}>
                              {p.fullName}
                              {p.srn ? ` (${p.srn})` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {slotMode === "ONLINE" ? (
                      <div className="space-y-2">
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={useJitsi}
                            onChange={(e) => setUseJitsi(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300"
                          />
                          <span>
                            Auto-generate zero-auth Jitsi room (
                            <code>meet.jit.si/pesu-...</code>)
                          </span>
                        </label>
                        {useJitsi ? (
                          <p className="text-xs text-slate-500">
                            {JITSI_MODERATOR_HINT}
                          </p>
                        ) : (
                          <div className="space-y-1">
                            <Label htmlFor={`url-${key}`}>
                              Meeting URL (https://)
                            </Label>
                            <Input
                              id={`url-${key}`}
                              type="url"
                              required
                              placeholder="https://meet.google.com/..."
                              value={meetingUrl}
                              onChange={(e) => setMeetingUrl(e.target.value)}
                              className="h-9 text-sm"
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <Label htmlFor={`venue-${key}`}>Venue / Room</Label>
                        <Input
                          id={`venue-${key}`}
                          required
                          placeholder="e.g. RR Campus B-Block 402"
                          value={venueRoom}
                          onChange={(e) => setVenueRoom(e.target.value)}
                          className="h-9 text-sm"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Input
                        placeholder="Optional scheduling note..."
                        value={rescheduleNote}
                        onChange={(e) => setRescheduleNote(e.target.value)}
                        className="h-9 max-w-sm text-xs"
                      />
                      <Button type="submit" size="sm" disabled={isPending}>
                        {isPending ? "Scheduling..." : "Confirm & Notify Candidate"}
                      </Button>
                    </div>
                  </form>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
