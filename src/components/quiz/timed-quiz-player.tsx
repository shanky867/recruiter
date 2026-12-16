"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  saveQuizProgressAction,
  submitQuizAttemptAction,
} from "@/actions/quizzes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface SanitizedQuizQuestion {
  questionId: string;
  prompt: string;
  points: number;
  options: string[];
}

interface TimedQuizPlayerProps {
  clubName: string;
  positionTitle: string;
  roundName: string;
  attemptId: string;
  initialStatus: string;
  initialSecondsLeft: number;
  initialAnswers: Record<string, number>;
  initialAutoScore: number | null;
  maxScore: number;
  questions: SanitizedQuizQuestion[];
}

function formatCountdown(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function TimedQuizPlayer({
  clubName,
  positionTitle,
  roundName,
  attemptId,
  initialStatus,
  initialSecondsLeft,
  initialAnswers,
  initialAutoScore,
  maxScore,
  questions,
}: TimedQuizPlayerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [status, setStatus] = useState(initialStatus);
  const [secondsLeft, setSecondsLeft] = useState(initialSecondsLeft);
  const [answers, setAnswers] =
    useState<Record<string, number>>(initialAnswers);
  const [finalScore, setFinalScore] = useState<number | null>(initialAutoScore);
  const [error, setError] = useState<string | null>(null);

  const answersRef = useRef(answers);
  const submittedOnceRef = useRef(initialStatus !== "IN_PROGRESS");

  useEffect(() => {
    if (status !== "IN_PROGRESS") return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (!submittedOnceRef.current) {
            submittedOnceRef.current = true;
            startTransition(async () => {
              const res = await submitQuizAttemptAction({
                attemptId,
                answersJson: answersRef.current,
              });
              if (res.ok) {
                setStatus(res.status ?? "SUBMITTED");
                setFinalScore(res.autoScore ?? 0);
                router.refresh();
              } else {
                setError(res.error ?? "Auto-submission error.");
              }
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [attemptId, router, status]);

  function selectOption(questionId: string, displayIdx: number) {
    if (status !== "IN_PROGRESS") return;
    const next = { ...answers, [questionId]: displayIdx };
    setAnswers(next);
    answersRef.current = next;
    void saveQuizProgressAction({ attemptId, answersJson: next });
  }

  function handleSubmit() {
    if (submittedOnceRef.current) return;
    submittedOnceRef.current = true;
    setError(null);
    startTransition(async () => {
      const res = await submitQuizAttemptAction({
        attemptId,
        answersJson: answersRef.current,
      });
      if (!res.ok) {
        submittedOnceRef.current = false;
        setError(res.error ?? "Failed to submit quiz.");
        return;
      }
      setStatus(res.status ?? "SUBMITTED");
      setFinalScore(res.autoScore ?? 0);
      router.refresh();
    });
  }

  if (status !== "IN_PROGRESS") {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>
              {clubName} — {roundName}
            </CardTitle>
            <Badge variant={status === "SUBMITTED" ? "success" : "warning"}>
              {status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p>
            Your timed assessment for <strong>{positionTitle}</strong> has been
            recorded.
          </p>
          <p className="text-lg font-bold">
            Auto-Graded Score: {finalScore ?? 0} / {maxScore}
          </p>
          <Link href="/dashboard">
            <Button>Return to Dashboard</Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Card className="sticky top-2 z-10 border-blue-200 bg-white/95 backdrop-blur dark:border-blue-900 dark:bg-slate-900/95">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h1 className="font-bold">
              {clubName} · {positionTitle} ({roundName})
            </h1>
            <p className="text-xs text-slate-500">
              Answers autosave immediately on click. Safe against browser
              refresh.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Badge variant={secondsLeft < 60 ? "destructive" : "default"}>
              <span className="font-mono text-sm">
                {formatCountdown(secondsLeft)}
              </span>
            </Badge>
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={handleSubmit}
            >
              {isPending ? "Submitting..." : "Submit Quiz"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {questions.map((q, idx) => (
          <Card key={q.questionId} className="p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium">
                <span className="mr-2 font-mono text-xs text-slate-500">
                  Q{idx + 1}.
                </span>
                {q.prompt}
              </p>
              <Badge variant="outline">{q.points} pt(s)</Badge>
            </div>

            <div className="mt-3 space-y-2">
              {q.options.map((opt, optIdx) => {
                const chosen = answers[q.questionId] === optIdx;
                return (
                  <label
                    key={optIdx}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
                      chosen
                        ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40"
                        : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`q-${q.questionId}`}
                      checked={chosen}
                      onChange={() => selectOption(q.questionId, optIdx)}
                    />
                    <span>{opt}</span>
                  </label>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
