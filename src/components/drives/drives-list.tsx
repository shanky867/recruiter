"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createDriveAction,
  duplicateDriveAction,
  type DriveActionResult,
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

interface DriveSummary {
  id: string;
  title: string;
  slug: string;
  status: string;
  closesAt: string | null;
  positionCount: number;
  applicationCount: number;
}

interface DrivesListProps {
  clubId: string;
  clubSlug: string;
  canManageDrives: boolean;
  canViewApplicants: boolean;
  drives: DriveSummary[];
}

const INIT: DriveActionResult = { ok: false };

export function DrivesList({
  clubId,
  clubSlug,
  canManageDrives,
  canViewApplicants,
  drives,
}: DrivesListProps) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(createDriveAction, INIT);
  const [banner, setBanner] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  async function handleDuplicate(driveId: string) {
    setDuplicatingId(driveId);
    const res = await duplicateDriveAction(clubId, driveId);
    setDuplicatingId(null);
    setBanner(res.message ?? res.error ?? null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Recruitment Drives
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Create drives, customize per-role forms &amp; interview pipelines, or
          duplicate a past drive as a template.
        </p>
      </div>

      {banner && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
          {banner}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {drives.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-slate-500">
                No recruitment drives yet. Create your first drive on the right.
              </CardContent>
            </Card>
          ) : (
            drives.map((d) => (
              <Card key={d.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold">{d.title}</h3>
                      <Badge
                        variant={
                          d.status === "OPEN"
                            ? "success"
                            : d.status === "DRAFT"
                              ? "warning"
                              : "secondary"
                        }
                      >
                        {d.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      /c/{clubSlug}/drives/{d.slug} · {d.positionCount} role(s) ·{" "}
                      {d.applicationCount} application(s)
                      {d.closesAt
                        ? ` · Closes ${new Date(d.closesAt).toLocaleDateString()}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canViewApplicants && (
                      <Link href={`/club/${clubSlug}/drives/${d.id}/applicants`}>
                        <Button size="sm" variant="outline">
                          Applicants &amp; Leaderboard
                        </Button>
                      </Link>
                    )}
                    {canManageDrives && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={duplicatingId === d.id}
                          onClick={() => handleDuplicate(d.id)}
                        >
                          {duplicatingId === d.id
                            ? "Duplicating..."
                            : "Duplicate"}
                        </Button>
                        <Link href={`/club/${clubSlug}/drives/${d.id}/builder`}>
                          <Button size="sm">Open Builder</Button>
                        </Link>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        {canManageDrives && (
          <Card className="h-fit">
          <CardHeader>
            <CardTitle>Create New Drive</CardTitle>
            <CardDescription>
              Starts in DRAFT until you configure positions &amp; publish.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={formAction} className="space-y-3">
              <input type="hidden" name="clubId" value={clubId} />
              {state.error && (
                <p className="text-xs font-medium text-red-600">{state.error}</p>
              )}
              {state.message && (
                <p className="text-xs font-medium text-emerald-600">
                  {state.message}
                </p>
              )}
              <div className="space-y-1">
                <Label htmlFor="drv-title">Drive Title</Label>
                <Input
                  id="drv-title"
                  name="title"
                  required
                  placeholder="Spring 2027 Recruitment"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="drv-slug">URL Slug</Label>
                <Input
                  id="drv-slug"
                  name="slug"
                  required
                  placeholder="spring-2027"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="drv-max">Max Roles / Student</Label>
                  <Input
                    id="drv-max"
                    name="maxRolesPerApplicant"
                    type="number"
                    min={1}
                    max={10}
                    defaultValue={2}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="drv-offer">Dual-Role Offers</Label>
                  <select
                    id="drv-offer"
                    name="dualRoleOfferPolicy"
                    defaultValue="PICK_ONE"
                    className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="PICK_ONE">Pick One</option>
                    <option value="ALLOW_MULTIPLE">Allow Multiple</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="drv-close">Application Deadline</Label>
                <Input
                  id="drv-close"
                  name="closesAt"
                  type="datetime-local"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input type="checkbox" name="anonymousR1" />
                Enable Anonymous Round 1 Screening (hide Name/SRN)
              </label>
              <Button type="submit" className="w-full" disabled={pending}>
                {pending ? "Creating..." : "Create Draft Drive"}
              </Button>
            </form>
          </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
