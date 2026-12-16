"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveEventAction, upsertEventAction } from "@/actions/events";
import { EVENT_TYPES } from "@/db/schema/phase2";
import { paiseToRupees } from "@/lib/phase2/finance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ClubEventRow {
  id: string;
  title: string;
  slug: string;
  eventType: string;
  visibility: string;
  status: string;
  mode: string;
  startsAtIso: string;
  endsAtIso: string;
  venue: string | null;
  capacity: number | null;
  budgetAllocatedPaise: number;
  registrationCount: number;
}

interface EventsHubProps {
  clubId: string;
  clubSlug: string;
  canManageEvents: boolean;
  canApproveEvents: boolean;
  events: ClubEventRow[];
}

function defaultStartEndLocal(): { start: string; end: string } {
  const s = new Date(Date.now() + 24 * 60 * 60_000);
  s.setHours(16, 0, 0, 0);
  const e = new Date(s.getTime() + 2 * 60 * 60_000);
  const fmt = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return { start: fmt(s), end: fmt(e) };
}

export function EventsHub({
  clubId,
  clubSlug,
  canManageEvents,
  canApproveEvents,
  events,
}: EventsHubProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [eventType, setEventType] =
    useState<(typeof EVENT_TYPES)[number]>("WORKSHOP");
  const [visibility, setVisibility] = useState<"PUBLIC" | "INTERNAL">("PUBLIC");
  const [mode, setMode] = useState<"ONLINE" | "OFFLINE" | "HYBRID">("OFFLINE");
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [endsAtLocal, setEndsAtLocal] = useState("");
  const [venue, setVenue] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [capacity, setCapacity] = useState("");
  const [budgetRupees, setBudgetRupees] = useState("0");
  const [description, setDescription] = useState("");
  const [publishNow, setPublishNow] = useState(true);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function openCreateForm() {
    if (!startsAtLocal) {
      const defaults = defaultStartEndLocal();
      setStartsAtLocal(defaults.start);
      setEndsAtLocal(defaults.end);
    }
    setShowCreate((v) => !v);
    setFeedback(null);
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const s = new Date(startsAtLocal);
    const en = new Date(endsAtLocal);
    if (Number.isNaN(s.getTime()) || Number.isNaN(en.getTime())) {
      setFeedback({ ok: false, message: "Choose valid start and end dates." });
      return;
    }

    startTransition(async () => {
      const res = await upsertEventAction({
        clubId,
        clubSlug,
        title,
        slug,
        eventType,
        visibility,
        status: publishNow ? "PUBLISHED" : "DRAFT",
        mode,
        startsAtIso: s.toISOString(),
        endsAtIso: en.toISOString(),
        venue,
        meetingUrl,
        capacity: capacity.trim() ? Number(capacity) : "",
        budgetRupees,
        description,
      });
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to create." });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Created." });
      setTitle("");
      setSlug("");
      setDescription("");
      setShowCreate(false);
      router.refresh();
    });
  }

  function handleApprove(eventId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await approveEventAction({ clubId, clubSlug, eventId });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Updated.",
      });
      if (res.ok) router.refresh();
    });
  }

  // Group events chronologically by Month-Year for Calendar view
  const eventsByMonth = new Map<string, ClubEventRow[]>();
  for (const ev of events) {
    const label = new Date(ev.startsAtIso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      month: "long",
      year: "numeric",
    });
    const list = eventsByMonth.get(label) ?? [];
    list.push(ev);
    eventsByMonth.set(label, list);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Events &amp; Club Calendar</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Organize public workshops, hackathons, and internal meetups with
            custom registration forms, QR attendance, tasks, and certificates.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={viewMode === "list" ? "default" : "outline"}
            onClick={() => setViewMode("list")}
          >
            List View
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === "calendar" ? "default" : "outline"}
            onClick={() => setViewMode("calendar")}
          >
            Calendar View
          </Button>
          {canManageEvents && (
            <Button type="button" size="sm" onClick={openCreateForm}>
              {showCreate ? "Close Form" : "+ Create Event"}
            </Button>
          )}
        </div>
      </div>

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

      {showCreate && canManageEvents && (
        <Card>
          <CardHeader>
            <CardTitle>Create Club Event</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1 md:col-span-2">
                  <Label>Event Title</Label>
                  <Input
                    required
                    minLength={3}
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (!slug) {
                        setSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, "-")
                            .replace(/^-+|-+$/g, "")
                            .slice(0, 50),
                        );
                      }
                    }}
                    placeholder="e.g. PESU GenAI Hands-On Workshop"
                  />
                </div>
                <div className="space-y-1">
                  <Label>URL Slug</Label>
                  <Input
                    required
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="genai-workshop"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Type</Label>
                  <select
                    value={eventType}
                    onChange={(e) =>
                      setEventType(
                        e.target.value as (typeof EVENT_TYPES)[number],
                      )
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    {EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1">
                  <Label>Visibility</Label>
                  <select
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(e.target.value as "PUBLIC" | "INTERNAL")
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="PUBLIC">PUBLIC (All Students)</option>
                    <option value="INTERNAL">INTERNAL (Members Only)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Mode</Label>
                  <select
                    value={mode}
                    onChange={(e) =>
                      setMode(e.target.value as "ONLINE" | "OFFLINE" | "HYBRID")
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="OFFLINE">OFFLINE</option>
                    <option value="ONLINE">ONLINE</option>
                    <option value="HYBRID">HYBRID</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Starts At</Label>
                  <Input
                    type="datetime-local"
                    required
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Ends At</Label>
                  <Input
                    type="datetime-local"
                    required
                    value={endsAtLocal}
                    onChange={(e) => setEndsAtLocal(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1">
                  <Label>Venue</Label>
                  <Input
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                    placeholder="MRD Auditorium / EC Hall"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Online URL (https:// opt)</Label>
                  <Input
                    type="url"
                    value={meetingUrl}
                    onChange={(e) => setMeetingUrl(e.target.value)}
                    placeholder="https://meet.jit.si/..."
                  />
                </div>
                <div className="space-y-1">
                  <Label>Capacity (blank = unlimited)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    placeholder="120"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Budget (INR ₹)</Label>
                  <Input
                    value={budgetRupees}
                    onChange={(e) => setBudgetRupees(e.target.value)}
                    placeholder="5000"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label>Description</Label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={publishNow}
                    onChange={(e) => setPublishNow(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    {canApproveEvents
                      ? "Publish immediately"
                      : "Submit for Head/Vice-Head approval"}
                  </span>
                </label>

                <Button type="submit" disabled={isPending}>
                  {isPending ? "Saving..." : "Create Event"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {events.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500">
          No events created yet.
        </Card>
      ) : viewMode === "list" ? (
        <div className="space-y-3">
          {events.map((ev) => (
            <Card key={ev.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{ev.title}</span>
                    <Badge variant="outline">{ev.eventType}</Badge>
                    <Badge variant="outline">{ev.visibility}</Badge>
                    <Badge
                      variant={
                        ev.status === "PUBLISHED" || ev.status === "COMPLETED"
                          ? "success"
                          : ev.status === "PENDING_APPROVAL"
                            ? "warning"
                            : "secondary"
                      }
                    >
                      {ev.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    {new Date(ev.startsAtIso).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    IST · {ev.mode}
                    {ev.venue ? ` · ${ev.venue}` : ""} ·{" "}
                    {ev.registrationCount} registered
                    {ev.capacity ? ` / ${ev.capacity}` : ""} · Budget:{" "}
                    {paiseToRupees(ev.budgetAllocatedPaise)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {ev.status === "PENDING_APPROVAL" && canApproveEvents && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleApprove(ev.id)}
                    >
                      Approve &amp; Publish
                    </Button>
                  )}
                  <Link href={`/c/${clubSlug}/events/${ev.slug}`}>
                    <Button size="sm" variant="outline">
                      Public / Register Page
                    </Button>
                  </Link>
                  {canManageEvents && (
                    <Link href={`/club/${clubSlug}/events/${ev.id}`}>
                      <Button size="sm">Manage Event</Button>
                    </Link>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {Array.from(eventsByMonth.entries()).map(([month, monthEvents]) => (
            <Card key={month} className="p-4">
              <h2 className="text-sm font-semibold">{month}</h2>
              <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {monthEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <p className="font-semibold text-blue-600 dark:text-blue-400">
                      {new Date(ev.startsAtIso).toLocaleDateString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}
                    </p>
                    <p className="mt-1 text-sm font-semibold">{ev.title}</p>
                    <p className="mt-0.5 text-slate-500">
                      {ev.status} · {ev.visibility} · {ev.registrationCount} reg
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Link href={`/c/${clubSlug}/events/${ev.slug}`}>
                        <Button size="sm" variant="outline">
                          View
                        </Button>
                      </Link>
                      {canManageEvents && (
                        <Link href={`/club/${clubSlug}/events/${ev.id}`}>
                          <Button size="sm">Manage</Button>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
