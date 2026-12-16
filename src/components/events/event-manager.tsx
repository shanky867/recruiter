"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  approveEventAction,
  checkInAttendeeAction,
  deleteEventTaskAction,
  issueEventCertificatesAction,
  saveEventFormFieldsAction,
  toggleEventTaskAction,
  upsertEventAction,
  upsertEventTaskAction,
} from "@/actions/events";
import { EVENT_TYPES } from "@/db/schema/phase2";
import { paiseToRupees } from "@/lib/phase2/finance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormBuilder, type EditableFormField } from "@/components/drives/form-builder";

export interface EventTaskRow {
  id: string;
  title: string;
  assigneeName: string | null;
  dueAtIso: string | null;
  isCompleted: boolean;
}

export interface EventRegRow {
  id: string;
  fullName: string;
  srn: string | null;
  email: string;
  status: string;
  checkinToken: string;
  checkedInAtIso: string | null;
  certificateIssuedAtIso: string | null;
}

export interface EventFinanceEntryRow {
  id: string;
  entryType: string;
  category: string;
  amountPaise: number;
  description: string;
  status: string;
  entryDateIso: string;
}

interface EventManagerProps {
  clubId: string;
  clubSlug: string;
  canApprove: boolean;
  formId: string;
  event: {
    id: string;
    title: string;
    slug: string;
    eventType: (typeof EVENT_TYPES)[number];
    visibility: "PUBLIC" | "INTERNAL";
    status: "DRAFT" | "PENDING_APPROVAL" | "PUBLISHED" | "COMPLETED" | "CANCELLED";
    mode: "ONLINE" | "OFFLINE" | "HYBRID";
    startsAtLocal: string;
    endsAtLocal: string;
    venue: string;
    meetingUrl: string;
    capacity: string;
    budgetRupees: string;
    budgetAllocatedPaise: number;
    description: string;
    postEventSummary: string;
  };
  fields: EditableFormField[];
  tasks: EventTaskRow[];
  members: Array<{ userId: string; fullName: string; srn: string | null }>;
  registrations: EventRegRow[];
  ledgerEntries: EventFinanceEntryRow[];
}

export function EventManager({
  clubId,
  clubSlug,
  canApprove,
  formId,
  event,
  fields,
  tasks,
  members,
  registrations,
  ledgerEntries,
}: EventManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [tab, setTab] = useState<
    "details" | "form" | "tasks" | "checkin" | "budget"
  >("details");

  const [title, setTitle] = useState(event.title);
  const [slug, setSlug] = useState(event.slug);
  const [eventType, setEventType] = useState(event.eventType);
  const [visibility, setVisibility] = useState(event.visibility);
  const [status, setStatus] = useState(event.status);
  const [mode, setMode] = useState(event.mode);
  const [startsAtLocal, setStartsAtLocal] = useState(event.startsAtLocal);
  const [endsAtLocal, setEndsAtLocal] = useState(event.endsAtLocal);
  const [venue, setVenue] = useState(event.venue);
  const [meetingUrl, setMeetingUrl] = useState(event.meetingUrl);
  const [capacity, setCapacity] = useState(event.capacity);
  const [budgetRupees, setBudgetRupees] = useState(event.budgetRupees);
  const [description, setDescription] = useState(event.description);
  const [postEventSummary, setPostEventSummary] = useState(
    event.postEventSummary,
  );

  // Tasks state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDueLocal, setTaskDueLocal] = useState("");

  // QR Check-In state
  const [qrPayload, setQrPayload] = useState("");

  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const s = new Date(startsAtLocal);
    const en = new Date(endsAtLocal);
    if (Number.isNaN(s.getTime()) || Number.isNaN(en.getTime())) {
      setFeedback({ ok: false, message: "Invalid dates." });
      return;
    }
    startTransition(async () => {
      const res = await upsertEventAction({
        clubId,
        clubSlug,
        eventId: event.id,
        title,
        slug,
        eventType,
        visibility,
        status,
        mode,
        startsAtIso: s.toISOString(),
        endsAtIso: en.toISOString(),
        venue,
        meetingUrl,
        capacity: capacity.trim() ? Number(capacity) : "",
        budgetRupees,
        description,
        postEventSummary,
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Updated.",
      });
      if (res.ok) router.refresh();
    });
  }

  function handleApprove() {
    setFeedback(null);
    startTransition(async () => {
      const res = await approveEventAction({
        clubId,
        clubSlug,
        eventId: event.id,
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Approved.",
      });
      if (res.ok) router.refresh();
    });
  }

  function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertEventTaskAction({
        clubId,
        clubSlug,
        eventId: event.id,
        title: taskTitle,
        assigneeUserId: taskAssignee || null,
        dueAtIso: taskDueLocal ? new Date(taskDueLocal).toISOString() : "",
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Task saved.",
      });
      if (res.ok) {
        setTaskTitle("");
        setTaskDueLocal("");
        router.refresh();
      }
    });
  }

  function handleCheckIn(payload: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await checkInAttendeeAction({
        clubId,
        clubSlug,
        eventId: event.id,
        payload,
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Check-in processed.",
      });
      if (res.ok) {
        setQrPayload("");
        router.refresh();
      }
    });
  }

  function handleIssueCertificates() {
    setFeedback(null);
    startTransition(async () => {
      const res = await issueEventCertificatesAction({
        clubId,
        clubSlug,
        eventId: event.id,
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Updated.",
      });
      if (res.ok) router.refresh();
    });
  }

  const attendedCount = registrations.filter(
    (r) => r.status === "ATTENDED",
  ).length;
  const approvedExpensesPaise = ledgerEntries
    .filter(
      (e) =>
        e.entryType !== "INCOME" &&
        (e.status === "APPROVED" || e.status === "REIMBURSED"),
    )
    .reduce((sum, e) => sum + e.amountPaise, 0);
  const approvedIncomePaise = ledgerEntries
    .filter((e) => e.entryType === "INCOME" && e.status === "APPROVED")
    .reduce((sum, e) => sum + e.amountPaise, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href={`/club/${clubSlug}/events`}
            className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            &larr; Back to Events &amp; Calendar
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">{event.title}</h1>
            <Badge variant="outline">{event.status}</Badge>
          </div>
          <p className="text-xs text-slate-500">
            /c/{clubSlug}/events/{event.slug}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {event.status === "PENDING_APPROVAL" && canApprove && (
            <Button size="sm" disabled={isPending} onClick={handleApprove}>
              Approve &amp; Publish
            </Button>
          )}
          <Link href={`/c/${clubSlug}/events/${event.slug}`}>
            <Button size="sm" variant="outline">
              Public Event Page &rarr;
            </Button>
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["details", "Details & Post-Event Report"],
            ["form", `Registration Form (${fields.length})`],
            ["tasks", `Tasks (${tasks.length})`],
            [
              "checkin",
              `QR Attendance & Certificates (${attendedCount}/${registrations.length})`,
            ],
            ["budget", "Event Budget vs Actuals"],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={tab === key ? "default" : "outline"}
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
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

      {tab === "details" && (
        <Card>
          <CardHeader>
            <CardTitle>Event Settings &amp; Post-Event Report</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveDetails} className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1">
                  <Label>Title</Label>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Slug</Label>
                  <Input
                    required
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Status</Label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as typeof event.status)
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="DRAFT">DRAFT</option>
                    <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                    <option value="PUBLISHED">PUBLISHED</option>
                    <option value="COMPLETED">COMPLETED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-4">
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
                <div className="space-y-1">
                  <Label>Visibility</Label>
                  <select
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(e.target.value as "PUBLIC" | "INTERNAL")
                    }
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="PUBLIC">PUBLIC</option>
                    <option value="INTERNAL">INTERNAL</option>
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
                  <Label>Allocated Budget (₹)</Label>
                  <Input
                    value={budgetRupees}
                    onChange={(e) => setBudgetRupees(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-4">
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
                <div className="space-y-1">
                  <Label>Venue</Label>
                  <Input
                    value={venue}
                    onChange={(e) => setVenue(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Capacity</Label>
                  <Input
                    type="number"
                    min={1}
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label>Online Meeting URL (https://)</Label>
                <Input
                  type="url"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label>Event Description</Label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="space-y-1">
                <Label>Post-Event Report / Retrospective Summary</Label>
                <textarea
                  rows={3}
                  value={postEventSummary}
                  onChange={(e) => setPostEventSummary(e.target.value)}
                  placeholder="Attendance highlights, speaker feedback, lessons learned..."
                  className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <Button type="submit" disabled={isPending}>
                {isPending ? "Saving..." : "Save Event Details"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === "form" && (
        <FormBuilder
          clubId={clubId}
          formId={formId}
          positions={[]}
          initialFields={fields}
          onSaveFields={(fieldsPayload) =>
            saveEventFormFieldsAction({
              clubId,
              clubSlug,
              eventId: event.id,
              formId,
              fields: fieldsPayload,
            })
          }
        />
      )}

      {tab === "tasks" && (
        <Card>
          <CardHeader>
            <CardTitle>Organizing Team Checklist</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={handleAddTask}
              className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-4 dark:border-slate-800"
            >
              <Input
                required
                minLength={2}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title (e.g. Book auditorium mic)"
                className="md:col-span-2"
              />
              <select
                value={taskAssignee}
                onChange={(e) => setTaskAssignee(e.target.value)}
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                    {m.srn ? ` (${m.srn})` : ""}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <Input
                  type="datetime-local"
                  value={taskDueLocal}
                  onChange={(e) => setTaskDueLocal(e.target.value)}
                  className="text-xs"
                />
                <Button type="submit" size="sm" disabled={isPending}>
                  Add
                </Button>
              </div>
            </form>

            <div className="space-y-2">
              {tasks.length === 0 ? (
                <p className="text-sm text-slate-500">No tasks added yet.</p>
              ) : (
                tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <label className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={t.isCompleted}
                        onChange={(e) =>
                          startTransition(async () => {
                            await toggleEventTaskAction({
                              clubId,
                              clubSlug,
                              taskId: t.id,
                              isCompleted: e.target.checked,
                            });
                            router.refresh();
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span
                        className={
                          t.isCompleted
                            ? "line-through text-slate-400"
                            : "font-medium"
                        }
                      >
                        {t.title}
                      </span>
                      {t.assigneeName && (
                        <Badge variant="outline">{t.assigneeName}</Badge>
                      )}
                      {t.dueAtIso && (
                        <span className="text-slate-500">
                          Due{" "}
                          {new Date(t.dueAtIso).toLocaleDateString("en-IN")}
                        </span>
                      )}
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          await deleteEventTaskAction({
                            clubId,
                            clubSlug,
                            taskId: t.id,
                          });
                          router.refresh();
                        })
                      }
                    >
                      Delete
                    </Button>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "checkin" && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCheckIn(qrPayload);
                }}
                className="flex flex-1 flex-wrap items-center gap-2"
              >
                <Input
                  required
                  value={qrPayload}
                  onChange={(e) => setQrPayload(e.target.value)}
                  placeholder="Scan or paste QR code (EVENT:<regId>:<code12>)..."
                  className="max-w-md text-xs"
                />
                <Button type="submit" size="sm" disabled={isPending}>
                  Verify &amp; Check In
                </Button>
              </form>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending || attendedCount === 0}
                onClick={handleIssueCertificates}
              >
                Issue Certificates ({attendedCount} attended)
              </Button>
            </div>
          </Card>

          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
                <tr>
                  <th className="p-3">Attendee</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Check-In Code</th>
                  <th className="p-3">Certificate</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {registrations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="p-6 text-center text-sm text-slate-500"
                    >
                      No registrations yet.
                    </td>
                  </tr>
                ) : (
                  registrations.map((r) => (
                    <tr key={r.id}>
                      <td className="p-3">
                        <p className="font-semibold">
                          {r.fullName}
                          {r.srn ? ` (${r.srn})` : ""}
                        </p>
                        <p className="text-slate-500">{r.email}</p>
                      </td>
                      <td className="p-3">
                        <Badge
                          variant={
                            r.status === "ATTENDED"
                              ? "success"
                              : r.status === "WAITLISTED"
                                ? "warning"
                                : "default"
                          }
                        >
                          {r.status}
                        </Badge>
                      </td>
                      <td className="p-3 font-mono">{r.checkinToken}</td>
                      <td className="p-3">
                        {r.certificateIssuedAtIso ? (
                          <Link
                            href={`/dashboard/certificates/${r.id}`}
                            className="text-blue-600 hover:underline"
                          >
                            Issued ↗
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-3">
                        {r.status !== "ATTENDED" && r.status !== "CANCELLED" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() => handleCheckIn(r.id)}
                          >
                            Check In
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === "budget" && (
        <Card className="p-5 space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-xs text-slate-500">Allocated Budget</p>
              <p className="mt-1 text-lg font-bold">
                {paiseToRupees(event.budgetAllocatedPaise)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-xs text-slate-500">Actual Income</p>
              <p className="mt-1 text-lg font-bold text-emerald-600">
                {paiseToRupees(approvedIncomePaise)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-xs text-slate-500">Actual Approved Spend</p>
              <p className="mt-1 text-lg font-bold text-red-600">
                {paiseToRupees(approvedExpensesPaise)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <p className="text-xs text-slate-500">Budget Remaining</p>
              <p className="mt-1 text-lg font-bold">
                {paiseToRupees(
                  event.budgetAllocatedPaise - approvedExpensesPaise,
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              Linked Ledger Entries ({ledgerEntries.length})
            </h3>
            <Link href={`/club/${clubSlug}/finance`}>
              <Button size="sm" variant="outline">
                Open Club Finance Ledger &rarr;
              </Button>
            </Link>
          </div>

          {ledgerEntries.length === 0 ? (
            <p className="text-xs text-slate-500">
              No finance ledger entries linked to this event yet.
            </p>
          ) : (
            <div className="space-y-2">
              {ledgerEntries.map((le) => (
                <div
                  key={le.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <div>
                    <span className="font-semibold">{le.description}</span>
                    <p className="text-slate-500">
                      {le.entryType} · {le.category} ·{" "}
                      {new Date(le.entryDateIso).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold">
                      {paiseToRupees(le.amountPaise)}
                    </span>
                    <Badge variant="outline">{le.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
