"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteQuestionAction,
  upsertQuestionAction,
} from "@/actions/question-bank";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface QuestionBankRow {
  id: string;
  domainId: string;
  domainName: string;
  positionHint: string | null;
  prompt: string;
  referenceAnswer: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  tags: string[];
  isActive: boolean;
  updatedAt: string;
}

interface QuestionBankManagerProps {
  clubId: string;
  clubSlug: string;
  domains: Array<{ id: string; name: string }>;
  initialQuestions: QuestionBankRow[];
}

export function QuestionBankManager({
  clubId,
  clubSlug,
  domains,
  initialQuestions,
}: QuestionBankManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [filterDomainId, setFilterDomainId] = useState<string>("ALL");
  const [filterDifficulty, setFilterDifficulty] = useState<string>("ALL");
  const [search, setSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [domainId, setDomainId] = useState<string>(domains[0]?.id ?? "");
  const [difficulty, setDifficulty] = useState<"EASY" | "MEDIUM" | "HARD">(
    "MEDIUM",
  );
  const [positionHint, setPositionHint] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [prompt, setPrompt] = useState("");
  const [referenceAnswer, setReferenceAnswer] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function resetForm() {
    setEditingId(null);
    setDomainId(domains[0]?.id ?? "");
    setDifficulty("MEDIUM");
    setPositionHint("");
    setTagsText("");
    setPrompt("");
    setReferenceAnswer("");
    setIsActive(true);
  }

  function startEdit(q: QuestionBankRow) {
    setEditingId(q.id);
    setDomainId(q.domainId);
    setDifficulty(q.difficulty);
    setPositionHint(q.positionHint ?? "");
    setTagsText(q.tags.join(", "));
    setPrompt(q.prompt);
    setReferenceAnswer(q.referenceAnswer);
    setIsActive(q.isActive);
    setFeedback(null);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const parsedTags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await upsertQuestionAction({
        clubId,
        clubSlug,
        questionId: editingId ?? undefined,
        domainId,
        positionHint,
        prompt,
        referenceAnswer,
        difficulty,
        tags: parsedTags,
        isActive,
      });

      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to save." });
        return;
      }

      setFeedback({ ok: true, message: res.message ?? "Saved." });
      resetForm();
      router.refresh();
    });
  }

  function handleDelete(questionId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteQuestionAction({
        clubId,
        clubSlug,
        questionId,
      });
      setConfirmDeleteId(null);
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to delete." });
        return;
      }
      if (editingId === questionId) {
        resetForm();
      }
      setFeedback({ ok: true, message: res.message ?? "Deleted." });
      router.refresh();
    });
  }

  const filtered = initialQuestions.filter((q) => {
    if (filterDomainId !== "ALL" && q.domainId !== filterDomainId) return false;
    if (filterDifficulty !== "ALL" && q.difficulty !== filterDifficulty)
      return false;
    if (search.trim()) {
      const term = search.trim().toLowerCase();
      const hay = [
        q.prompt,
        q.referenceAnswer,
        q.positionHint ?? "",
        ...q.tags,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  const diffVariant = (d: "EASY" | "MEDIUM" | "HARD") =>
    d === "EASY" ? "success" : d === "HARD" ? "destructive" : "warning";

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              {editingId ? "Edit Question" : "Add Question to Domain Bank"}
            </h2>
            <p className="text-xs text-slate-500">
              Questions are drawn deterministically per candidate by difficulty
              and optional tags during live interviews.
            </p>
          </div>
          {editingId && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={resetForm}
              disabled={isPending}
            >
              Cancel Edit
            </Button>
          )}
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="qb-domain">Domain</Label>
              <select
                id="qb-domain"
                value={domainId}
                onChange={(e) => setDomainId(e.target.value)}
                required
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qb-diff">Difficulty</Label>
              <select
                id="qb-diff"
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as "EASY" | "MEDIUM" | "HARD")
                }
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="EASY">EASY</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HARD">HARD</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qb-hint">Position Hint (optional)</Label>
              <Input
                id="qb-hint"
                placeholder="e.g. ML Engineer"
                value={positionHint}
                onChange={(e) => setPositionHint(e.target.value)}
                maxLength={120}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qb-tags">Tags (comma separated)</Label>
              <Input
                id="qb-tags"
                placeholder="e.g. dsa, graphs, react"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qb-prompt">Question Prompt</Label>
            <textarea
              id="qb-prompt"
              required
              minLength={5}
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Write the exact interview question..."
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qb-ref">
              Reference Answer / Evaluation Rubric (hidden by default in
              Cockpit)
            </Label>
            <textarea
              id="qb-ref"
              required
              rows={3}
              value={referenceAnswer}
              onChange={(e) => setReferenceAnswer(e.target.value)}
              placeholder="Key points expected in a strong answer, complexity, or follow-ups..."
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Active (eligible for random interview draws)</span>
            </label>

            <Button type="submit" disabled={isPending || domains.length === 0}>
              {isPending
                ? "Saving..."
                : editingId
                  ? "Update Question"
                  : "Add Question"}
            </Button>
          </div>
        </form>

        {feedback && (
          <p
            className={`mt-3 rounded-lg px-3 py-2 text-sm ${
              feedback.ok
                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
            }`}
          >
            {feedback.message}
          </p>
        )}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">
            Bank Questions ({filtered.length}
            {filtered.length !== initialQuestions.length
              ? ` of ${initialQuestions.length}`
              : ""}
            )
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterDomainId}
              onChange={(e) => setFilterDomainId(e.target.value)}
              aria-label="Filter by domain"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">All Domains</option>
              {domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={filterDifficulty}
              onChange={(e) => setFilterDifficulty(e.target.value)}
              aria-label="Filter by difficulty"
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">All Difficulties</option>
              <option value="EASY">EASY</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HARD">HARD</option>
            </select>

            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search prompt or tag..."
              className="h-9 w-52 text-xs"
            />
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {filtered.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">
              No questions match your filters yet.
            </p>
          ) : (
            filtered.map((q) => (
              <div
                key={q.id}
                className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={diffVariant(q.difficulty)}>
                      {q.difficulty}
                    </Badge>
                    <Badge variant="outline">{q.domainName}</Badge>
                    {q.positionHint && (
                      <Badge variant="outline">{q.positionHint}</Badge>
                    )}
                    {!q.isActive && <Badge variant="warning">INACTIVE</Badge>}
                    {q.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => startEdit(q)}
                      disabled={isPending}
                    >
                      Edit
                    </Button>

                    {confirmDeleteId === q.id ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => handleDelete(q.id)}
                          disabled={isPending}
                        >
                          Confirm
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={isPending}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(q.id)}
                        disabled={isPending}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>

                <p className="mt-2 whitespace-pre-wrap text-sm font-medium">
                  {q.prompt}
                </p>

                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                    Show reference answer
                  </summary>
                  <p className="mt-1.5 whitespace-pre-wrap rounded bg-slate-50 p-2.5 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    {q.referenceAnswer}
                  </p>
                </details>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
