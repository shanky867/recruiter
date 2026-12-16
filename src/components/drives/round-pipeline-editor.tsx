"use client";

import { useState } from "react";
import { savePositionRoundsAction } from "@/actions/drives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface EditableRound {
  id?: string;
  name: string;
  mode: "ASYNC_FORM" | "ONLINE" | "OFFLINE";
  defaultVenue: string;
  defaultMeetingUrl: string;
  evaluatorUserIds: string[];
  easy: number;
  medium: number;
  hard: number;
  tagsText: string;
}

interface RoundPipelineEditorProps {
  clubId: string;
  driveId: string;
  positions: Array<{
    id: string;
    title: string;
    domainId: string;
    rounds: EditableRound[];
  }>;
  evaluators: Array<{ userId: string; fullName: string; srn: string | null }>;
  bankCountsByDomain: Record<
    string,
    { easy: number; medium: number; hard: number }
  >;
}

export function RoundPipelineEditor({
  clubId,
  driveId,
  positions,
  evaluators,
  bankCountsByDomain,
}: RoundPipelineEditorProps) {
  const [selectedPositionId, setSelectedPositionId] = useState(
    positions[0]?.id ?? "",
  );
  const [roundsByPos, setRoundsByPos] = useState<Record<string, EditableRound[]>>(
    () =>
      Object.fromEntries(positions.map((p) => [p.id, p.rounds])),
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  if (positions.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate-500">
          Add at least one position first to configure per-role interview rounds.
        </CardContent>
      </Card>
    );
  }

  const currentPos =
    positions.find((p) => p.id === selectedPositionId) ?? positions[0];
  const currentRounds = roundsByPos[currentPos.id] ?? [];
  const bankSupply = bankCountsByDomain[currentPos.domainId] ?? {
    easy: 0,
    medium: 0,
    hard: 0,
  };

  function updateRounds(updater: (prev: EditableRound[]) => EditableRound[]) {
    setRoundsByPos((prev) => ({
      ...prev,
      [currentPos.id]: updater(prev[currentPos.id] ?? []),
    }));
  }

  async function handleSave() {
    setSaving(true);
    setStatus(null);
    const res = await savePositionRoundsAction({
      clubId,
      driveId,
      positionId: currentPos.id,
      rounds: currentRounds.map((r) => ({
        id: r.id,
        name: r.name,
        mode: r.mode,
        defaultVenue: r.defaultVenue,
        defaultMeetingUrl: r.defaultMeetingUrl,
        evaluatorUserIds: r.evaluatorUserIds,
        questionRecipeJson:
          r.mode === "ASYNC_FORM"
            ? null
            : {
                easy: r.easy,
                medium: r.medium,
                hard: r.hard,
                tags: r.tagsText
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean),
              },
      })),
    });
    setSaving(false);
    setStatus(res.message ?? res.error ?? null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="round-pos-select">Position Pipeline:</Label>
          <select
            id="round-pos-select"
            value={currentPos.id}
            onChange={(e) => setSelectedPositionId(e.target.value)}
            className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <Badge variant="outline">
            Domain Bank: {bankSupply.easy} Easy · {bankSupply.medium} Med ·{" "}
            {bankSupply.hard} Hard
          </Badge>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              updateRounds((prev) => [
                ...prev,
                {
                  name: `Round ${prev.length + 1}`,
                  mode: "ONLINE",
                  defaultVenue: "",
                  defaultMeetingUrl: "",
                  evaluatorUserIds: [],
                  easy: 2,
                  medium: 2,
                  hard: 1,
                  tagsText: "",
                },
              ])
            }
          >
            + Add Round
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save Rounds"}
          </Button>
        </div>
      </div>

      {status && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
          {status}
        </div>
      )}

      <div className="space-y-4">
        {currentRounds.map((r, idx) => {
          const shortSupply =
            r.mode !== "ASYNC_FORM" &&
            (r.easy > bankSupply.easy ||
              r.medium > bankSupply.medium ||
              r.hard > bankSupply.hard);

          return (
            <Card key={`${currentPos.id}-${idx}`}>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
                <CardTitle className="text-base">
                  Round {idx + 1}: {r.name}
                </CardTitle>
                {currentRounds.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      updateRounds((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    Remove
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label>Round Name</Label>
                    <Input
                      value={r.name}
                      onChange={(e) =>
                        updateRounds((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Mode</Label>
                    <select
                      value={r.mode}
                      onChange={(e) =>
                        updateRounds((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  mode: e.target.value as EditableRound["mode"],
                                }
                              : item,
                          ),
                        )
                      }
                      className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="ASYNC_FORM">Async Form Screening</option>
                      <option value="ONLINE">Online Interview</option>
                      <option value="OFFLINE">Offline Interview</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>
                      {r.mode === "OFFLINE"
                        ? "Default Venue / Room"
                        : "Default Meeting URL (https://)"}
                    </Label>
                    {r.mode === "OFFLINE" ? (
                      <Input
                        value={r.defaultVenue}
                        onChange={(e) =>
                          updateRounds((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, defaultVenue: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="MRD Block Room 302"
                      />
                    ) : (
                      <Input
                        value={r.defaultMeetingUrl}
                        onChange={(e) =>
                          updateRounds((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, defaultMeetingUrl: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="https://meet.google.com/..."
                      />
                    )}
                  </div>
                </div>

                {r.mode !== "ASYNC_FORM" && (
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                      <span className="text-xs font-semibold uppercase text-slate-500">
                        Randomized Question Draw Recipe
                      </span>
                      {shortSupply && (
                        <Badge variant="warning">
                          Warning: Domain bank has fewer questions than recipe
                        </Badge>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <div className="space-y-1">
                        <Label className="text-xs">Easy Count</Label>
                        <Input
                          type="number"
                          min={0}
                          max={20}
                          value={r.easy}
                          onChange={(e) =>
                            updateRounds((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, easy: Number(e.target.value) || 0 }
                                  : item,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Medium Count</Label>
                        <Input
                          type="number"
                          min={0}
                          max={20}
                          value={r.medium}
                          onChange={(e) =>
                            updateRounds((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      medium: Number(e.target.value) || 0,
                                    }
                                  : item,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Hard Count</Label>
                        <Input
                          type="number"
                          min={0}
                          max={20}
                          value={r.hard}
                          onChange={(e) =>
                            updateRounds((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, hard: Number(e.target.value) || 0 }
                                  : item,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Tags (comma-sep)</Label>
                        <Input
                          value={r.tagsText}
                          onChange={(e) =>
                            updateRounds((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, tagsText: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder="dsa, sql"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Assigned Evaluators / Interviewers
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {evaluators.map((ev) => {
                      const checked = r.evaluatorUserIds.includes(ev.userId);
                      return (
                        <label
                          key={ev.userId}
                          className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              updateRounds((prev) =>
                                prev.map((item, i) => {
                                  if (i !== idx) return item;
                                  const next = e.target.checked
                                    ? [...item.evaluatorUserIds, ev.userId]
                                    : item.evaluatorUserIds.filter(
                                        (id) => id !== ev.userId,
                                      );
                                  return { ...item, evaluatorUserIds: next };
                                }),
                              )
                            }
                          />
                          {ev.fullName}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
