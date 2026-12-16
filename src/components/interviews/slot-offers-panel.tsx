"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  cancelSlotOfferAction,
  publishSlotOfferAction,
} from "@/actions/self-booking";
import { JITSI_MODERATOR_HINT } from "@/lib/recruitment/jitsi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PanelistOption } from "./interviewer-queue";

export interface RoundOfferTarget {
  roundId: string;
  label: string;
  mode: string;
  defaultVenue: string | null;
  canScheduleAll: boolean;
}

export interface PublishedSlotOfferRow {
  id: string;
  roundLabel: string;
  interviewerName: string;
  mode: string;
  startsAtIso: string;
  venueRoom: string | null;
  meetingUrl: string | null;
  status: string;
}

interface SlotOffersPanelProps {
  clubId: string;
  clubSlug: string;
  currentUserId: string;
  rounds: RoundOfferTarget[];
  panelists: PanelistOption[];
  offers: PublishedSlotOfferRow[];
}

function formatNextHourLocal(): string {
  const d = new Date(Date.now() + 60 * 60_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SlotOffersPanel({
  clubId,
  clubSlug,
  currentUserId,
  rounds,
  panelists,
  offers,
}: SlotOffersPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [openForm, setOpenForm] = useState(false);
  const [roundId, setRoundId] = useState(rounds[0]?.roundId ?? "");
  const [interviewerId, setInterviewerId] = useState(currentUserId);
  const [mode, setMode] = useState<"ONLINE" | "OFFLINE">("ONLINE");
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [useJitsi, setUseJitsi] = useState(true);
  const [meetingUrl, setMeetingUrl] = useState("");
  const [venueRoom, setVenueRoom] = useState("");
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const selectedRound = rounds.find((r) => r.roundId === roundId);

  function toggleForm() {
    if (!openForm && !startsAtLocal) {
      setStartsAtLocal(formatNextHourLocal());
    }
    setOpenForm((v) => !v);
    setFeedback(null);
  }

  function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const dt = new Date(startsAtLocal);
    if (Number.isNaN(dt.getTime())) {
      setFeedback({ ok: false, message: "Choose a valid start date/time." });
      return;
    }

    startTransition(async () => {
      const res = await publishSlotOfferAction({
        clubId,
        clubSlug,
        roundId,
        interviewerUserId: interviewerId,
        mode,
        startsAtIso: dt.toISOString(),
        durationMinutes,
        venueRoom,
        meetingUrl,
        useJitsi,
      });
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to publish." });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Published." });
      setOpenForm(false);
      router.refresh();
    });
  }

  function handleCancel(offerId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelSlotOfferAction({ clubId, clubSlug, offerId });
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to cancel." });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Cancelled." });
      router.refresh();
    });
  }

  if (rounds.length === 0) return null;

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">
            Candidate Self-Booking Slot Pool ({offers.filter((o) => o.status === "OPEN").length} open)
          </h2>
          <p className="text-xs text-slate-500">
            Publish open time windows so shortlisted candidates can self-book a
            slot directly from their dashboard.
          </p>
        </div>

        <Button type="button" size="sm" variant="outline" onClick={toggleForm}>
          {openForm ? "Close" : "+ Publish Open Slot"}
        </Button>
      </div>

      {openForm && (
        <form
          onSubmit={handlePublish}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1">
              <Label>Round</Label>
              <select
                value={roundId}
                onChange={(e) => setRoundId(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {rounds.map((r) => (
                  <option key={r.roundId} value={r.roundId}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label>Mode</Label>
              <select
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value as "ONLINE" | "OFFLINE")
                }
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="ONLINE">ONLINE</option>
                <option value="OFFLINE">OFFLINE</option>
              </select>
            </div>

            <div className="space-y-1">
              <Label>Start (Local)</Label>
              <Input
                type="datetime-local"
                required
                value={startsAtLocal}
                onChange={(e) => setStartsAtLocal(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label>Duration (min)</Label>
              <Input
                type="number"
                min={5}
                max={240}
                value={durationMinutes}
                onChange={(e) =>
                  setDurationMinutes(Number(e.target.value) || 30)
                }
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label>Interviewer</Label>
              <select
                value={interviewerId}
                disabled={!selectedRound?.canScheduleAll}
                onChange={(e) => setInterviewerId(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
              >
                {panelists.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.fullName}
                    {p.srn ? ` (${p.srn})` : ""}
                  </option>
                ))}
              </select>
            </div>

            {mode === "ONLINE" ? (
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs pt-5">
                  <input
                    type="checkbox"
                    checked={useJitsi}
                    onChange={(e) => setUseJitsi(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Auto-generate Jitsi room</span>
                </label>
                {useJitsi ? (
                  <p className="text-[11px] text-slate-500">
                    {JITSI_MODERATOR_HINT}
                  </p>
                ) : (
                  <Input
                    type="url"
                    required
                    placeholder="https://meet.google.com/..."
                    value={meetingUrl}
                    onChange={(e) => setMeetingUrl(e.target.value)}
                    className="h-8 text-xs"
                  />
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <Label>Venue / Room</Label>
                <Input
                  required
                  placeholder={
                    selectedRound?.defaultVenue ?? "e.g. EC Block Room 204"
                  }
                  value={venueRoom}
                  onChange={(e) => setVenueRoom(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            )}
          </div>

          <Button type="submit" size="sm" disabled={isPending}>
            {isPending ? "Publishing..." : "Publish Slot Offer"}
          </Button>
        </form>
      )}

      {feedback && (
        <p
          className={`rounded px-3 py-2 text-xs ${
            feedback.ok
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          {feedback.message}
        </p>
      )}

      {offers.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {offers.map((o) => (
            <div
              key={o.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <Badge
                    variant={
                      o.status === "OPEN"
                        ? "default"
                        : o.status === "BOOKED"
                          ? "success"
                          : "secondary"
                    }
                  >
                    {o.status}
                  </Badge>
                  <span className="truncate font-medium">{o.roundLabel}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {new Date(o.startsAtIso).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}{" "}
                  IST · {o.interviewerName}
                </p>
              </div>
              {o.status === "OPEN" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() => handleCancel(o.id)}
                >
                  Cancel
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
