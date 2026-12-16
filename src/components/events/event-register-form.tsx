"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { registerForEventAction } from "@/actions/events";
import { isFieldVisible } from "@/lib/recruitment/form-branching";
import type { FormFieldSpec } from "@/lib/recruitment/form-validator";
import { formatCheckinPayload } from "@/lib/phase2/events";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface EventRegisterFormProps {
  eventId: string;
  clubSlug: string;
  canRegister: boolean;
  blockReason?: string;
  isSignedIn: boolean;
  fields: FormFieldSpec[];
  existingRegistration: {
    id: string;
    status: string;
    checkinToken: string;
    certificateIssuedAtIso: string | null;
  } | null;
}

export function EventRegisterForm({
  eventId,
  clubSlug,
  canRegister,
  blockReason,
  isSignedIn,
  fields,
  existingRegistration,
}: EventRegisterFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const fieldMap = useMemo(
    () => new Map(fields.map((f) => [f.id, f])),
    [fields],
  );

  function setAnswer(fieldId: string, val: unknown) {
    setAnswers((prev) => ({ ...prev, [fieldId]: val }));
  }

  function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await registerForEventAction({ eventId, answers });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Registration failed.",
        });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Registered!" });
      router.refresh();
    });
  }

  if (existingRegistration && existingRegistration.status !== "CANCELLED") {
    const qrText = formatCheckinPayload(
      existingRegistration.id,
      existingRegistration.checkinToken,
    );
    return (
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Your Event Pass</CardTitle>
            <Badge
              variant={
                existingRegistration.status === "ATTENDED"
                  ? "success"
                  : existingRegistration.status === "WAITLISTED"
                    ? "warning"
                    : "default"
              }
            >
              {existingRegistration.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900">
            <p className="text-xs font-medium text-slate-500">
              Show this check-in pass code to event organizers at entry:
            </p>
            <p className="mt-1 font-mono text-lg font-bold tracking-wider">
              {existingRegistration.checkinToken}
            </p>
            <p className="mt-1 break-all font-mono text-[11px] text-slate-500">
              QR Payload: {qrText}
            </p>
          </div>

          {existingRegistration.certificateIssuedAtIso && (
            <Link href={`/dashboard/certificates/${existingRegistration.id}`}>
              <Button>View &amp; Print Verified Certificate</Button>
            </Link>
          )}
        </CardContent>
      </Card>
    );
  }

  if (!isSignedIn) {
    return (
      <Card className="p-6 text-center text-sm">
        <p className="text-slate-600 dark:text-slate-400">
          Sign in with your PESU Portal account to register for this event.
        </p>
        <Link href={`/login?next=/c/${clubSlug}`} className="mt-3 inline-block">
          <Button>Sign In to Register</Button>
        </Link>
      </Card>
    );
  }

  if (!canRegister) {
    return (
      <Card className="p-6 text-sm text-amber-800 dark:text-amber-200">
        {blockReason ?? "Registrations are currently closed."}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Event Registration</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleRegister} className="space-y-4">
          {fields.map((f) => {
            if (!isFieldVisible(f, answers, fieldMap)) return null;
            const val = answers[f.id];
            const choices = f.optionsJson?.choices ?? [];

            return (
              <div key={f.id} className="space-y-1.5">
                <Label htmlFor={`evfld-${f.id}`}>
                  {f.label}
                  {f.isRequired && <span className="ml-1 text-red-600">*</span>}
                </Label>
                {f.helpText && (
                  <p className="text-xs text-slate-500">{f.helpText}</p>
                )}

                {(f.fieldType === "SHORT_TEXT" || f.fieldType === "URL") && (
                  <Input
                    id={`evfld-${f.id}`}
                    type={f.fieldType === "URL" ? "url" : "text"}
                    value={typeof val === "string" ? val : ""}
                    onChange={(e) => setAnswer(f.id, e.target.value)}
                  />
                )}

                {f.fieldType === "PARAGRAPH" && (
                  <textarea
                    id={`evfld-${f.id}`}
                    rows={3}
                    value={typeof val === "string" ? val : ""}
                    onChange={(e) => setAnswer(f.id, e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                )}

                {f.fieldType === "DATETIME" && (
                  <Input
                    id={`evfld-${f.id}`}
                    type="datetime-local"
                    value={typeof val === "string" ? val : ""}
                    onChange={(e) => setAnswer(f.id, e.target.value)}
                  />
                )}

                {f.fieldType === "DROPDOWN" && (
                  <select
                    id={`evfld-${f.id}`}
                    value={typeof val === "string" ? val : ""}
                    onChange={(e) => setAnswer(f.id, e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="">Select an option...</option>
                    {choices.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}

                {f.fieldType === "MCQ" && (
                  <div className="space-y-1">
                    {choices.map((c) => (
                      <label key={c} className="flex items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name={`ev-mcq-${f.id}`}
                          checked={val === c}
                          onChange={() => setAnswer(f.id, c)}
                        />
                        {c}
                      </label>
                    ))}
                  </div>
                )}

                {f.fieldType === "CHECKBOXES" && (
                  <div className="space-y-1">
                    {choices.map((c) => {
                      const arr = Array.isArray(val) ? (val as string[]) : [];
                      return (
                        <label
                          key={c}
                          className="flex items-center gap-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={arr.includes(c)}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...arr, c]
                                : arr.filter((x) => x !== c);
                              setAnswer(f.id, next);
                            }}
                          />
                          {c}
                        </label>
                      );
                    })}
                  </div>
                )}

                {f.fieldType === "LINEAR_SCALE" && (
                  <div className="flex flex-wrap gap-2">
                    {Array.from(
                      {
                        length:
                          (f.optionsJson?.scaleMax ?? 5) -
                          (f.optionsJson?.scaleMin ?? 1) +
                          1,
                      },
                      (_, i) => (f.optionsJson?.scaleMin ?? 1) + i,
                    ).map((n) => (
                      <label key={n} className="flex items-center gap-1 text-sm">
                        <input
                          type="radio"
                          name={`ev-scale-${f.id}`}
                          checked={val === n}
                          onChange={() => setAnswer(f.id, n)}
                        />
                        {n}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {feedback && (
            <p
              className={`text-sm ${
                feedback.ok ? "text-emerald-700" : "text-red-600"
              }`}
            >
              {feedback.message}
            </p>
          )}

          <Button type="submit" disabled={isPending}>
            {isPending ? "Submitting..." : "Confirm Registration"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
