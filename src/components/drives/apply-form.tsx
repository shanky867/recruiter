"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  saveApplicationDraftAction,
  submitApplicationsAction,
} from "@/actions/applications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isFieldVisible } from "@/lib/recruitment/form-branching";
import type { FormFieldSpec } from "@/lib/recruitment/form-validator";

export interface ApplyPositionItem {
  id: string;
  title: string;
  domainName: string;
  seats: number;
  eligible: boolean;
  reasons: string[];
  existingStatus: string | null;
  editable: boolean;
  lockReason?: string;
}

interface ApplyFormProps {
  clubName: string;
  clubAccent: string;
  clubAccentFg: string;
  driveId: string;
  driveTitle: string;
  closesAt: string | null;
  maxRoles: number;
  positions: ApplyPositionItem[];
  fields: FormFieldSpec[];
  initialSelectedPositionIds: string[];
  initialAnswers: Record<string, unknown>;
  userId: string;
}

export function ApplyForm({
  clubName,
  clubAccent,
  clubAccentFg,
  driveId,
  driveTitle,
  closesAt,
  maxRoles,
  positions,
  fields,
  initialSelectedPositionIds,
  initialAnswers,
  userId,
}: ApplyFormProps) {
  const router = useRouter();
  const storageKey = `pesu-draft:${driveId}:${userId}`;

  const [selectedPositions, setSelectedPositions] = useState<string[]>(
    initialSelectedPositionIds,
  );
  const [answers, setAnswers] = useState<Record<string, unknown>>(initialAnswers);
  const [dpdpConsent, setDpdpConsent] = useState(
    initialSelectedPositionIds.length > 0,
  );
  const [autosaveText, setAutosaveText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Check whether a localStorage draft exists without hydration mismatch
  const hasLocalDraft = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      return () => window.removeEventListener("storage", cb);
    },
    () => {
      try {
        return (
          Object.keys(initialAnswers).length === 0 &&
          Boolean(localStorage.getItem(storageKey))
        );
      } catch {
        return false;
      }
    },
    () => false,
  );

  // Sync changes out to localStorage (pure external-system effect, no setState)
  useEffect(() => {
    try {
      if (selectedPositions.length === 0 && Object.keys(answers).length === 0) {
        return;
      }
      localStorage.setItem(
        storageKey,
        JSON.stringify({ positionIds: selectedPositions, answers }),
      );
    } catch {
      // ignore quota issues
    }
  }, [answers, selectedPositions, storageKey]);

  function restoreLocalDraft() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        positionIds?: string[];
        answers?: Record<string, unknown>;
      };
      if (parsed.answers) setAnswers(parsed.answers);
      if (parsed.positionIds?.length) setSelectedPositions(parsed.positionIds);
      setAutosaveText("Restored unsaved local draft");
    } catch {
      // ignore storage errors
    }
  }

  const commonFields = useMemo(
    () => fields.filter((f) => f.positionId === null),
    [fields],
  );

  const posMap = useMemo(
    () => new Map(positions.map((p) => [p.id, p])),
    [positions],
  );

  const fieldMap = useMemo(
    () => new Map(fields.map((f) => [f.id, f])),
    [fields],
  );

  const anyEditable =
    selectedPositions.length === 0 ||
    selectedPositions.some((id) => posMap.get(id)?.editable ?? true);

  function togglePosition(posId: string) {
    setSelectedPositions((prev) => {
      if (prev.includes(posId)) return prev.filter((id) => id !== posId);
      if (prev.length >= maxRoles) return prev;
      return [...prev, posId];
    });
    setAutosaveText("Draft autosaved locally");
  }

  function setAnswer(fieldId: string, value: unknown) {
    setAnswers((prev) => ({ ...prev, [fieldId]: value }));
    setAutosaveText("Draft autosaved locally");
    setFieldErrors((prev) => {
      if (!prev[fieldId]) return prev;
      const copy = { ...prev };
      delete copy[fieldId];
      return copy;
    });
  }

  async function handleSaveDraft() {
    setSavingDraft(true);
    setError(null);
    const res = await saveApplicationDraftAction({
      driveId,
      positionIds: selectedPositions,
      answers,
    });
    setSavingDraft(false);
    if (!res.ok) setError(res.error ?? "Failed to save draft.");
    else setAutosaveText(res.message ?? "Saved to server.");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    setSuccessMsg(null);

    const res = await submitApplicationsAction({
      driveId,
      positionIds: selectedPositions,
      answers,
      dpdpConsent,
    });

    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? "Submission failed.");
      if (res.fieldErrors) setFieldErrors(res.fieldErrors);
      return;
    }

    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
    setSuccessMsg(res.message ?? "Application submitted!");
    router.refresh();
  }

  function renderField(f: FormFieldSpec) {
    if (!isFieldVisible(f, answers, fieldMap)) {
      return null;
    }
    const val = answers[f.id];
    const err = fieldErrors[f.id];
    const choices = f.optionsJson?.choices ?? [];
    const locked = !anyEditable;

    return (
      <div key={f.id} className="space-y-1.5">
        <Label htmlFor={`fld-${f.id}`}>
          {f.label}
          {f.isRequired && <span className="ml-1 text-red-600">*</span>}
        </Label>
        {f.helpText && (
          <p className="text-xs text-slate-500">{f.helpText}</p>
        )}

        {f.fieldType === "SHORT_TEXT" && (
          <Input
            id={`fld-${f.id}`}
            disabled={locked}
            value={typeof val === "string" ? val : ""}
            onChange={(e) => setAnswer(f.id, e.target.value)}
          />
        )}

        {f.fieldType === "URL" && (
          <Input
            id={`fld-${f.id}`}
            type="url"
            disabled={locked}
            placeholder="https://..."
            value={typeof val === "string" ? val : ""}
            onChange={(e) => setAnswer(f.id, e.target.value)}
          />
        )}

        {f.fieldType === "PARAGRAPH" && (
          <textarea
            id={`fld-${f.id}`}
            rows={4}
            disabled={locked}
            value={typeof val === "string" ? val : ""}
            onChange={(e) => setAnswer(f.id, e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
          />
        )}

        {f.fieldType === "DATETIME" && (
          <Input
            id={`fld-${f.id}`}
            type="datetime-local"
            disabled={locked}
            value={typeof val === "string" ? val : ""}
            onChange={(e) => setAnswer(f.id, e.target.value)}
          />
        )}

        {f.fieldType === "DROPDOWN" && (
          <select
            id={`fld-${f.id}`}
            disabled={locked}
            value={typeof val === "string" ? val : ""}
            onChange={(e) => setAnswer(f.id, e.target.value)}
            className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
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
          <div className="space-y-1.5 pt-1">
            {choices.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`mcq-${f.id}`}
                  disabled={locked}
                  checked={val === c}
                  onChange={() => setAnswer(f.id, c)}
                />
                {c}
              </label>
            ))}
          </div>
        )}

        {f.fieldType === "CHECKBOXES" && (
          <div className="space-y-1.5 pt-1">
            {choices.map((c) => {
              const arr = Array.isArray(val) ? (val as string[]) : [];
              return (
                <label key={c} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={locked}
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
          <div className="flex flex-wrap gap-2 pt-1">
            {Array.from(
              {
                length:
                  (f.optionsJson?.scaleMax ?? 5) -
                  (f.optionsJson?.scaleMin ?? 1) +
                  1,
              },
              (_, idx) => (f.optionsJson?.scaleMin ?? 1) + idx,
            ).map((num) => (
              <button
                key={num}
                type="button"
                disabled={locked}
                onClick={() => setAnswer(f.id, num)}
                className={`h-9 w-9 rounded-md border text-sm font-medium ${
                  Number(val) === num
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
                }`}
              >
                {num}
              </button>
            ))}
          </div>
        )}

        {err && <p className="text-xs font-medium text-red-600">{err}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs font-semibold uppercase text-slate-500">
          {clubName}
        </p>
        <h1 className="text-2xl font-bold">{driveTitle}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <span>Pick up to {maxRoles} role(s)</span>
          {closesAt && (
            <span>Deadline: {new Date(closesAt).toLocaleString()}</span>
          )}
          {autosaveText && (
            <span className="text-emerald-600 dark:text-emerald-400">
              · {autosaveText}
            </span>
          )}
        </div>
      </div>

      {hasLocalDraft && !autosaveText && (
        <div className="flex items-center justify-between rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
          <span>You have an unsaved local draft from an earlier session.</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={restoreLocalDraft}
          >
            Restore Draft
          </Button>
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
          {successMsg}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Step 1: Select Role(s) (max {maxRoles})
          </CardTitle>
          <CardDescription>
            Each selected role creates an independent application pipeline.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {positions.map((pos) => {
            const checked = selectedPositions.includes(pos.id);
            const atCap = !checked && selectedPositions.length >= maxRoles;
            const disabled =
              !pos.eligible ||
              atCap ||
              (pos.existingStatus !== null &&
                pos.existingStatus !== "DRAFT" &&
                !pos.editable);

            return (
              <label
                key={pos.id}
                className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3.5 ${
                  checked
                    ? "border-blue-600 bg-blue-50/40 dark:bg-blue-950/20"
                    : "border-slate-200 dark:border-slate-800"
                } ${!pos.eligible ? "opacity-60" : ""}`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => togglePosition(pos.id)}
                    className="mt-1"
                  />
                  <div>
                    <p className="font-semibold">{pos.title}</p>
                    <p className="text-xs text-slate-500">
                      Domain: {pos.domainName} · {pos.seats} seats
                    </p>
                    {!pos.eligible && (
                      <p className="mt-1 text-xs font-medium text-red-600">
                        Ineligible: {pos.reasons.join(" · ")}
                      </p>
                    )}
                    {pos.lockReason && (
                      <p className="mt-1 text-xs text-amber-600">
                        {pos.lockReason}
                      </p>
                    )}
                  </div>
                </div>
                {pos.existingStatus && (
                  <Badge variant="outline">{pos.existingStatus}</Badge>
                )}
              </label>
            );
          })}
        </CardContent>
      </Card>

      {commonFields.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Step 2: Common Questions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {commonFields.map(renderField)}
          </CardContent>
        </Card>
      )}

      {selectedPositions.map((posId) => {
        const pos = posMap.get(posId);
        const roleFields = fields.filter((f) => f.positionId === posId);
        if (!pos || roleFields.length === 0) return null;
        return (
          <Card key={posId}>
            <CardHeader>
              <CardTitle className="text-base">
                {pos.title} — Role Questions
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {roleFields.map(renderField)}
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardContent className="space-y-4 pt-6">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={dpdpConsent}
              disabled={!anyEditable}
              onChange={(e) => setDpdpConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>DPDP Consent:</strong> I consent to {clubName} reviewing my
              profile and application responses for this recruitment drive.
            </span>
          </label>

          <div className="flex flex-wrap justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={savingDraft || !anyEditable}
              onClick={handleSaveDraft}
            >
              {savingDraft ? "Saving..." : "Save Draft"}
            </Button>
            <Button
              type="submit"
              disabled={submitting || !anyEditable || selectedPositions.length === 0}
              style={{ backgroundColor: clubAccent, color: clubAccentFg }}
            >
              {submitting ? "Submitting..." : "Submit Application"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
