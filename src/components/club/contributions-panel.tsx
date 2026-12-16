"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { recordMemberContributionAction } from "@/actions/events";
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

export interface ContributionSummaryRow {
  userId: string;
  fullName: string;
  srn: string | null;
  totalPoints: number;
  recentNotes: string[];
}

interface ContributionsPanelProps {
  clubId: string;
  clubSlug: string;
  canRecord: boolean;
  members: Array<{ userId: string; fullName: string; srn: string | null }>;
  contributions: ContributionSummaryRow[];
}

export function ContributionsPanel({
  clubId,
  clubSlug,
  canRecord,
  members,
  contributions,
}: ContributionsPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [targetUserId, setTargetUserId] = useState(members[0]?.userId ?? "");
  const [points, setPoints] = useState(10);
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await recordMemberContributionAction({
        clubId,
        clubSlug,
        userId: targetUserId,
        points,
        note,
      });
      setFeedback(res.message ?? res.error ?? null);
      if (res.ok) {
        setNote("");
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Member Attendance &amp; Contributions</CardTitle>
        <CardDescription>
          Points accrue automatically from event check-ins, completed event
          tasks, and manual organizer logs.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {canRecord && members.length > 0 && (
          <form
            onSubmit={handleRecord}
            className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-4 dark:border-slate-800"
          >
            <select
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.fullName}
                  {m.srn ? ` (${m.srn})` : ""}
                </option>
              ))}
            </select>
            <Input
              type="number"
              min={1}
              max={100}
              value={points}
              onChange={(e) => setPoints(Number(e.target.value) || 5)}
              className="h-9 text-xs"
            />
            <Input
              required
              minLength={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contribution reason..."
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? "Saving..." : "Add Points"}
            </Button>
          </form>
        )}

        {feedback && <p className="text-xs text-blue-600">{feedback}</p>}

        {contributions.length === 0 ? (
          <p className="text-xs text-slate-500">
            No member contribution records yet.
          </p>
        ) : (
          <div className="space-y-2">
            {contributions.map((c) => (
              <div
                key={c.userId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div>
                  <span className="font-semibold">
                    {c.fullName}
                    {c.srn ? ` (${c.srn})` : ""}
                  </span>
                  <p className="text-slate-500">
                    {c.recentNotes.slice(0, 2).join(" · ")}
                  </p>
                </div>
                <Badge variant="success">{c.totalPoints} pts</Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
