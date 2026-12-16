"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  deletePositionAction,
  updateDriveAction,
  upsertPositionAction,
} from "@/actions/drives";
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
import { PESU_BRANCHES, PESU_CAMPUSES } from "@/lib/security/validators";
import { FormBuilder, type EditableFormField } from "./form-builder";
import {
  RoundPipelineEditor,
  type EditableRound,
} from "./round-pipeline-editor";
import { QuizEditor, type EditableRoundQuiz } from "./quiz-editor";

interface DriveBuilderProps {
  clubId: string;
  clubSlug: string;
  drive: {
    id: string;
    title: string;
    slug: string;
    description: string;
    status: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
    opensAt: string;
    closesAt: string;
    maxRolesPerApplicant: number;
    dualRoleOfferPolicy: "ALLOW_MULTIPLE" | "PICK_ONE";
    anonymousR1: boolean;
  };
  formId: string;
  domains: Array<{ id: string; name: string }>;
  roles: Array<{ id: string; name: string; slug: string }>;
  positions: Array<{
    id: string;
    title: string;
    domainId: string;
    domainName: string;
    seats: number;
    targetRoleId: string;
    openToAll: boolean;
    allowedCampuses: string[];
    allowedBranches: string[];
    allowedSemesters: number[];
    rounds: EditableRound[];
  }>;
  fields: EditableFormField[];
  evaluators: Array<{ userId: string; fullName: string; srn: string | null }>;
  bankCountsByDomain: Record<
    string,
    { easy: number; medium: number; hard: number }
  >;
  roundQuizzes: EditableRoundQuiz[];
}

export function DriveBuilder({
  clubId,
  clubSlug,
  drive,
  formId,
  domains,
  roles,
  positions,
  fields,
  evaluators,
  bankCountsByDomain,
  roundQuizzes,
}: DriveBuilderProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"settings" | "form" | "rounds" | "quizzes">(
    "settings",
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [savingDrive, setSavingDrive] = useState(false);

  // Drive settings state
  const [title, setTitle] = useState(drive.title);
  const [slug, setSlug] = useState(drive.slug);
  const [description, setDescription] = useState(drive.description);
  const [status, setStatus] = useState(drive.status);
  const [closesAt, setClosesAt] = useState(drive.closesAt);
  const [maxRoles, setMaxRoles] = useState(drive.maxRolesPerApplicant);
  const [offerPolicy, setOfferPolicy] = useState(drive.dualRoleOfferPolicy);
  const [anonymousR1, setAnonymousR1] = useState(drive.anonymousR1);

  // New position form state
  const defaultMemberRoleId =
    roles.find((r) => r.slug === "member")?.id ?? roles[0]?.id ?? "";
  const [posTitle, setPosTitle] = useState("");
  const [posDomainId, setPosDomainId] = useState(domains[0]?.id ?? "");
  const [posSeats, setPosSeats] = useState(5);
  const [posTargetRoleId, setPosTargetRoleId] = useState(defaultMemberRoleId);
  const [posOpenToAll, setPosOpenToAll] = useState(true);
  const [posCampuses, setPosCampuses] = useState<string[]>([]);
  const [posBranches, setPosBranches] = useState<string[]>([]);
  const [posSemesters, setPosSemesters] = useState<number[]>([]);

  async function handleSaveDrive(overrideStatus?: typeof drive.status) {
    setSavingDrive(true);
    setStatusMsg(null);
    const nextStatus = overrideStatus ?? status;
    const res = await updateDriveAction({
      clubId,
      driveId: drive.id,
      title,
      slug,
      description,
      status: nextStatus,
      opensAt: drive.opensAt,
      closesAt,
      maxRolesPerApplicant: maxRoles,
      dualRoleOfferPolicy: offerPolicy,
      anonymousR1,
    });
    setSavingDrive(false);
    if (res.ok && overrideStatus) setStatus(overrideStatus);
    setStatusMsg(res.message ?? res.error ?? null);
    router.refresh();
  }

  async function handleAddPosition(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const res = await upsertPositionAction({
      clubId,
      driveId: drive.id,
      domainId: posDomainId,
      title: posTitle,
      seats: posSeats,
      targetRoleId: posTargetRoleId,
      openToAll: posOpenToAll,
      allowedCampuses: posCampuses,
      allowedBranches: posBranches,
      allowedSemesters: posSemesters,
    });
    setStatusMsg(res.message ?? res.error ?? null);
    if (res.ok) {
      setPosTitle("");
      router.refresh();
    }
  }

  async function handleDeletePos(positionId: string) {
    const res = await deletePositionAction(clubId, drive.id, positionId);
    setStatusMsg(res.message ?? res.error ?? null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{drive.title}</h1>
            <Badge
              variant={
                status === "OPEN"
                  ? "success"
                  : status === "DRAFT"
                    ? "warning"
                    : "secondary"
              }
            >
              {status}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            Public Apply URL: /c/{clubSlug}/drives/{slug}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href={`/c/${clubSlug}/drives/${slug}`}>
            <Button variant="outline" size="sm">
              Public Page ↗
            </Button>
          </Link>
          {status !== "OPEN" && (
            <Button
              size="sm"
              disabled={savingDrive}
              onClick={() => handleSaveDrive("OPEN")}
            >
              Publish Drive
            </Button>
          )}
          {status === "OPEN" && (
            <Button
              size="sm"
              variant="destructive"
              disabled={savingDrive}
              onClick={() => handleSaveDrive("CLOSED")}
            >
              Close Drive
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={tab === "settings" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("settings")}
        >
          Settings &amp; Positions ({positions.length})
        </Button>
        <Button
          type="button"
          variant={tab === "form" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("form")}
        >
          Form Builder ({fields.length})
        </Button>
        <Button
          type="button"
          variant={tab === "rounds" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("rounds")}
        >
          Round Pipelines
        </Button>
        <Button
          type="button"
          variant={tab === "quizzes" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("quizzes")}
        >
          Timed Quizzes
        </Button>
      </div>

      {statusMsg && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
          {statusMsg}
        </div>
      )}

      {tab === "settings" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Drive Settings</CardTitle>
              <CardDescription>
                Control deadline, max roles per applicant, and R1 anonymity.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Slug</Label>
                  <Input value={slug} onChange={(e) => setSlug(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Status</Label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as typeof drive.status)
                    }
                    className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="DRAFT">DRAFT</option>
                    <option value="OPEN">OPEN</option>
                    <option value="CLOSED">CLOSED</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Description</Label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Deadline</Label>
                  <Input
                    type="datetime-local"
                    value={closesAt}
                    onChange={(e) => setClosesAt(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Max Roles / Applicant</Label>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={maxRoles}
                    onChange={(e) => setMaxRoles(Number(e.target.value) || 1)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Dual-Role Offer Policy</Label>
                  <select
                    value={offerPolicy}
                    onChange={(e) =>
                      setOfferPolicy(
                        e.target.value as "ALLOW_MULTIPLE" | "PICK_ONE",
                      )
                    }
                    className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="PICK_ONE">Pick One Offer</option>
                    <option value="ALLOW_MULTIPLE">Allow Multiple</option>
                  </select>
                </div>
                <label className="mt-6 flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={anonymousR1}
                    onChange={(e) => setAnonymousR1(e.target.checked)}
                  />
                  Anonymous Round 1 Screening
                </label>
              </div>
              <Button
                type="button"
                disabled={savingDrive}
                onClick={() => handleSaveDrive()}
              >
                {savingDrive ? "Saving..." : "Save Drive Settings"}
              </Button>
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Open Positions ({positions.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {positions.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No positions added yet.
                  </p>
                ) : (
                  positions.map((pos) => (
                    <div
                      key={pos.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800"
                    >
                      <div>
                        <p className="font-semibold">
                          {pos.title} ({pos.seats} seats)
                        </p>
                        <p className="text-xs text-slate-500">
                          Domain: {pos.domainName} ·{" "}
                          {pos.openToAll
                            ? "Open to all PESU students"
                            : `Restricted (${pos.allowedCampuses.join("/") || "Any campus"})`}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeletePos(pos.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Add Position &amp; Eligibility Rules</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddPosition} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Role Title</Label>
                      <Input
                        required
                        value={posTitle}
                        onChange={(e) => setPosTitle(e.target.value)}
                        placeholder="Backend Engineer"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Seats</Label>
                      <Input
                        type="number"
                        min={1}
                        required
                        value={posSeats}
                        onChange={(e) => setPosSeats(Number(e.target.value) || 1)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Domain</Label>
                      <select
                        value={posDomainId}
                        onChange={(e) => setPosDomainId(e.target.value)}
                        className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                      >
                        {domains.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label>Target Role on Accept</Label>
                      <select
                        value={posTargetRoleId}
                        onChange={(e) => setPosTargetRoleId(e.target.value)}
                        className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={posOpenToAll}
                      onChange={(e) => setPosOpenToAll(e.target.checked)}
                    />
                    Open to all PESU students (disable hard eligibility filter)
                  </label>

                  {!posOpenToAll && (
                    <div className="space-y-2 rounded-md border border-slate-200 p-3 text-xs dark:border-slate-800">
                      <div>
                        <p className="font-semibold">Allowed Campuses</p>
                        <div className="flex gap-3 pt-1">
                          {PESU_CAMPUSES.map((c) => (
                            <label key={c} className="flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={posCampuses.includes(c)}
                                onChange={(e) =>
                                  setPosCampuses((prev) =>
                                    e.target.checked
                                      ? [...prev, c]
                                      : prev.filter((x) => x !== c),
                                  )
                                }
                              />
                              {c}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="font-semibold">Allowed Semesters</p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                            <label key={sem} className="flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={posSemesters.includes(sem)}
                                onChange={(e) =>
                                  setPosSemesters((prev) =>
                                    e.target.checked
                                      ? [...prev, sem]
                                      : prev.filter((x) => x !== sem),
                                  )
                                }
                              />
                              S{sem}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="font-semibold">Allowed Branches</p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {PESU_BRANCHES.map((b) => (
                            <label key={b} className="flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={posBranches.includes(b)}
                                onChange={(e) =>
                                  setPosBranches((prev) =>
                                    e.target.checked
                                      ? [...prev, b]
                                      : prev.filter((x) => x !== b),
                                  )
                                }
                              />
                              {b}
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <Button type="submit" className="w-full">
                    Add Position
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === "form" && (
        <FormBuilder
          clubId={clubId}
          driveId={drive.id}
          formId={formId}
          positions={positions.map((p) => ({ id: p.id, title: p.title }))}
          initialFields={fields}
        />
      )}

      {tab === "rounds" && (
        <RoundPipelineEditor
          clubId={clubId}
          driveId={drive.id}
          positions={positions.map((p) => ({
            id: p.id,
            title: p.title,
            domainId: p.domainId,
            rounds: p.rounds,
          }))}
          evaluators={evaluators}
          bankCountsByDomain={bankCountsByDomain}
        />
      )}

      {tab === "quizzes" && (
        <QuizEditor
          clubId={clubId}
          clubSlug={clubSlug}
          driveId={drive.id}
          rounds={roundQuizzes}
        />
      )}
    </div>
  );
}
