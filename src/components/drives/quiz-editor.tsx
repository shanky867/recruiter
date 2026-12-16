"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveRoundQuizAction } from "@/actions/quizzes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface EditableQuizQuestion {
  clientId: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  points: number;
}

export interface EditableRoundQuiz {
  roundId: string;
  label: string;
  durationMinutes: number;
  attemptCount: number;
  questions: EditableQuizQuestion[];
}

interface QuizEditorProps {
  clubId: string;
  clubSlug: string;
  driveId: string;
  rounds: EditableRoundQuiz[];
}

export function QuizEditor({
  clubId,
  clubSlug,
  driveId,
  rounds,
}: QuizEditorProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedRoundId, setSelectedRoundId] = useState(
    rounds[0]?.roundId ?? "",
  );
  const current =
    rounds.find((r) => r.roundId === selectedRoundId) ?? rounds[0];

  const [durationMinutes, setDurationMinutes] = useState(
    current?.durationMinutes ?? 0,
  );
  const [questions, setQuestions] = useState<EditableQuizQuestion[]>(
    current?.questions ?? [],
  );
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function selectRound(roundId: string) {
    setSelectedRoundId(roundId);
    const target = rounds.find((r) => r.roundId === roundId);
    setDurationMinutes(target?.durationMinutes ?? 0);
    setQuestions(target?.questions ?? []);
    setFeedback(null);
  }

  function addQuestion() {
    setQuestions((prev) => [
      ...prev,
      {
        clientId: globalThis.crypto.randomUUID(),
        prompt: "",
        options: ["", ""],
        correctOptionIndex: 0,
        points: 1,
      },
    ]);
  }

  function updateQuestion(
    clientId: string,
    patch: Partial<EditableQuizQuestion>,
  ) {
    setQuestions((prev) =>
      prev.map((q) => (q.clientId === clientId ? { ...q, ...patch } : q)),
    );
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!current) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await saveRoundQuizAction({
        clubId,
        clubSlug,
        driveId,
        roundId: current.roundId,
        durationMinutes,
        questions: questions.map((q) => ({
          prompt: q.prompt,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          points: q.points,
        })),
      });
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to save quiz." });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Saved." });
      router.refresh();
    });
  }

  if (rounds.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate-500">
          Add a position and rounds first before configuring a timed quiz.
        </CardContent>
      </Card>
    );
  }

  const locked = (current?.attemptCount ?? 0) > 0;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Candidate Timed Online Quiz</CardTitle>
            <p className="text-xs text-slate-500">
              Candidates receive shuffled questions &amp; option order with
              auto-save and auto-submission when the timer reaches 00:00. Set
              duration to 0 to disable.
            </p>
          </div>
          {locked && (
            <Badge variant="warning">
              Locked ({current.attemptCount} candidate attempt(s) started)
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Select Position Round</Label>
            <select
              value={selectedRoundId}
              onChange={(e) => selectRound(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              {rounds.map((r) => (
                <option key={r.roundId} value={r.roundId}>
                  {r.label}
                  {r.durationMinutes > 0
                    ? ` (${r.durationMinutes} min · ${r.questions.length} Qs)`
                    : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quiz-duration">
              Time Limit (minutes, 0 = disabled)
            </Label>
            <Input
              id="quiz-duration"
              type="number"
              min={0}
              max={180}
              disabled={locked}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 0)}
            />
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          {questions.map((q, qIdx) => (
            <div
              key={q.clientId}
              className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  Question #{qIdx + 1}
                </span>
                <div className="flex items-center gap-2">
                  <Label className="text-xs">Points</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    disabled={locked}
                    value={q.points}
                    onChange={(e) =>
                      updateQuestion(q.clientId, {
                        points: Number(e.target.value) || 1,
                      })
                    }
                    className="h-7 w-16 text-xs"
                  />
                  {!locked && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setQuestions((prev) =>
                          prev.filter((item) => item.clientId !== q.clientId),
                        )
                      }
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </div>

              <Input
                required
                disabled={locked}
                value={q.prompt}
                onChange={(e) =>
                  updateQuestion(q.clientId, { prompt: e.target.value })
                }
                placeholder="Enter MCQ question prompt..."
              />

              <div className="space-y-1.5">
                {q.options.map((opt, optIdx) => (
                  <div key={optIdx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`correct-${q.clientId}`}
                      disabled={locked}
                      checked={q.correctOptionIndex === optIdx}
                      onChange={() =>
                        updateQuestion(q.clientId, {
                          correctOptionIndex: optIdx,
                        })
                      }
                      aria-label={`Mark option ${optIdx + 1} correct`}
                    />
                    <Input
                      required
                      disabled={locked}
                      value={opt}
                      onChange={(e) => {
                        const nextOpts = [...q.options];
                        nextOpts[optIdx] = e.target.value;
                        updateQuestion(q.clientId, { options: nextOpts });
                      }}
                      placeholder={`Option ${optIdx + 1}`}
                      className="h-8 text-xs"
                    />
                    {!locked && q.options.length > 2 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          const nextOpts = q.options.filter(
                            (_, i) => i !== optIdx,
                          );
                          updateQuestion(q.clientId, {
                            options: nextOpts,
                            correctOptionIndex: Math.min(
                              q.correctOptionIndex,
                              nextOpts.length - 1,
                            ),
                          });
                        }}
                      >
                        ×
                      </Button>
                    )}
                  </div>
                ))}

                {!locked && q.options.length < 6 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      updateQuestion(q.clientId, {
                        options: [...q.options, ""],
                      })
                    }
                  >
                    + Add Option
                  </Button>
                )}
              </div>
            </div>
          ))}

          {!locked && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addQuestion}
              >
                + Add MCQ Question
              </Button>
              <Button type="submit" size="sm" disabled={isPending}>
                {isPending ? "Saving Quiz..." : "Save Round Quiz"}
              </Button>
            </div>
          )}
        </form>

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
      </CardContent>
    </Card>
  );
}
