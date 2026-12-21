"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createClubAction,
  deleteClubAction,
  emergencyHeadOverrideAction,
  resetUserPasswordAction,
  toggleClubStatusAction,
  toggleUserBanAction,
  type AdminActionResult,
} from "@/actions/admin";
import { purgeExpiredArchivedDrivePiiAction } from "@/actions/privacy";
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
import { CLUB_CATEGORIES } from "@/lib/security/club-validators";
import { CLUB_CAMPUSES } from "@/lib/security/validators";

interface AdminClubRow {
  id: string;
  name: string;
  slug: string;
  campus: string;
  category: string;
  status: string;
  memberCount: number;
  coHeads: string[];
}

interface AdminUserRow {
  id: string;
  srn: string | null;
  fullName: string;
  email: string;
  campus: string;
  branch: string;
  semester: number;
  isSuperAdmin: boolean;
  isBanned: boolean;
  anonymizedAt: string | null;
}

interface AdminAuditRow {
  id: string;
  action: string;
  targetType: string;
  clubName: string | null;
  actorName: string;
  impersonatedName: string | null;
  diffJson: Record<string, unknown>;
  createdAt: string;
}

interface AdminArchivedDriveRow {
  id: string;
  title: string;
  clubName: string;
  archivedAtIso: string | null;
  dpdpPurgeDueAtIso: string | null;
  purgeReady: boolean;
}

interface AdminConsoleProps {
  clubs: AdminClubRow[];
  users: AdminUserRow[];
  auditLogs: AdminAuditRow[];
  archivedDrives: AdminArchivedDriveRow[];
}

const INIT: AdminActionResult = { ok: false };

export function AdminConsole({
  clubs,
  users,
  auditLogs,
  archivedDrives,
}: AdminConsoleProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"clubs" | "users" | "audit" | "privacy">(
    "clubs",
  );
  const [userQuery, setUserQuery] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [tempPwdBox, setTempPwdBox] = useState<{
    name: string;
    password: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminClubRow | null>(null);
  const [deleteConfirmSlug, setDeleteConfirmSlug] = useState("");
  const [deletePending, setDeletePending] = useState(false);

  const [createState, createFormAction, createPending] = useActionState(
    createClubAction,
    INIT,
  );
  const [overrideState, overrideFormAction, overridePending] = useActionState(
    emergencyHeadOverrideAction,
    INIT,
  );

  const filteredUsers = users.filter((u) => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.srn?.toLowerCase().includes(q) ?? false)
    );
  });

  const filteredLogs = auditLogs.filter((l) => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorName.toLowerCase().includes(q) ||
      (l.clubName?.toLowerCase().includes(q) ?? false)
    );
  });

  async function handleToggleClub(clubId: string, current: string) {
    const next = current === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const res = await toggleClubStatusAction(clubId, next);
    setStatusBanner(res.message ?? res.error ?? null);
  }

  async function handleConfirmDeleteClub() {
    if (!deleteTarget) return;
    setDeletePending(true);
    try {
      const res = await deleteClubAction(deleteTarget.id, deleteConfirmSlug);
      setStatusBanner(res.message ?? res.error ?? null);
      if (res.ok) {
        setDeleteTarget(null);
        setDeleteConfirmSlug("");
        router.refresh();
      }
    } finally {
      setDeletePending(false);
    }
  }

  async function handleToggleBan(userId: string, currentBanned: boolean) {
    const res = await toggleUserBanAction(userId, !currentBanned);
    setStatusBanner(res.message ?? res.error ?? null);
  }

  async function handleResetPassword(userId: string, name: string) {
    const res = await resetUserPasswordAction(userId);
    if (res.ok && res.tempPassword) {
      setTempPwdBox({ name, password: res.tempPassword });
      setStatusBanner(res.message ?? null);
    } else {
      setStatusBanner(res.error ?? "Failed to reset password");
    }
  }

  async function handlePurgeDrive(driveId: string) {
    const res = await purgeExpiredArchivedDrivePiiAction({ driveId });
    setStatusBanner(res.message ?? res.error ?? null);
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Platform Super-Admin Console
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Provision official PESU clubs, override Co-Heads, moderate accounts,
            and inspect the immutable audit trail.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant={tab === "clubs" ? "default" : "outline"}
            onClick={() => setTab("clubs")}
          >
            Clubs ({clubs.length})
          </Button>
          <Button
            type="button"
            variant={tab === "users" ? "default" : "outline"}
            onClick={() => setTab("users")}
          >
            Users ({users.length})
          </Button>
          <Button
            type="button"
            variant={tab === "audit" ? "default" : "outline"}
            onClick={() => setTab("audit")}
          >
            Global Audit Log
          </Button>
          <Button
            type="button"
            variant={tab === "privacy" ? "default" : "outline"}
            onClick={() => setTab("privacy")}
          >
            DPDP Retention ({archivedDrives.length})
          </Button>
        </div>
      </div>

      {statusBanner && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
          {statusBanner}
        </div>
      )}

      {tempPwdBox && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-100">
          One-time temporary password for <strong>{tempPwdBox.name}</strong>:{" "}
          <code className="rounded bg-white px-2 py-0.5 font-mono font-bold text-slate-900">
            {tempPwdBox.password}
          </code>
        </div>
      )}

      {tab === "clubs" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Registered PESU Clubs</CardTitle>
              <CardDescription>
                Pre-approved clubs across RR &amp; EC campuses.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-3">Club</th>
                    <th className="py-2 pr-3">Campus</th>
                    <th className="py-2 pr-3">Co-Heads</th>
                    <th className="py-2 pr-3">Members</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {clubs.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold">{c.name}</p>
                        <p className="text-xs text-slate-500">
                          /c/{c.slug} · {c.category}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant="outline">{c.campus}</Badge>
                      </td>
                      <td className="py-3 pr-3 text-xs">
                        {c.coHeads.length > 0 ? c.coHeads.join(", ") : "None"}
                      </td>
                      <td className="py-3 pr-3">{c.memberCount}</td>
                      <td className="py-3 pr-3">
                        <Badge
                          variant={c.status === "ACTIVE" ? "success" : "destructive"}
                        >
                          {c.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleClub(c.id, c.status)}
                          >
                            {c.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            onClick={() => {
                              setDeleteTarget(c);
                              setDeleteConfirmSlug("");
                            }}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {deleteTarget && (
                <div className="mt-4 space-y-3 rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-950 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100">
                  <p className="font-semibold">
                    Permanently delete {deleteTarget.name} (/c/{deleteTarget.slug})?
                  </p>
                  <p className="text-xs text-red-900/80 dark:text-red-200/80">
                    This permanently removes all members, drives, applications,
                    events, and finance entries for this club. Audit history is
                    retained.
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[200px] flex-1 space-y-1">
                      <Label htmlFor="delete-club-confirm-slug">
                        Type <strong>{deleteTarget.slug}</strong> to confirm
                      </Label>
                      <Input
                        id="delete-club-confirm-slug"
                        value={deleteConfirmSlug}
                        onChange={(e) => setDeleteConfirmSlug(e.target.value)}
                        placeholder={deleteTarget.slug}
                        autoComplete="off"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={
                        deletePending ||
                        deleteConfirmSlug.trim().toLowerCase() !==
                          deleteTarget.slug.toLowerCase()
                      }
                      onClick={handleConfirmDeleteClub}
                    >
                      {deletePending ? "Deleting..." : "Confirm Delete"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={deletePending}
                      onClick={() => {
                        setDeleteTarget(null);
                        setDeleteConfirmSlug("");
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Provision New Club</CardTitle>
                <CardDescription>
                  Creates club, seeds 8 preset roles, and assigns initial Co-Head.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form action={createFormAction} className="space-y-3">
                  {createState.error && (
                    <p className="text-xs font-medium text-red-600">
                      {createState.error}
                    </p>
                  )}
                  {createState.message && (
                    <p className="text-xs font-medium text-emerald-600">
                      {createState.message}
                    </p>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor="club-name">Club Name</Label>
                    <Input id="club-name" name="name" required placeholder="Homebrew PESU" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="club-slug">URL Slug</Label>
                    <Input id="club-slug" name="slug" required placeholder="homebrew-pesu" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="club-campus">Campus</Label>
                      <select
                        id="club-campus"
                        name="campus"
                        defaultValue="RR"
                        className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                      >
                        {CLUB_CAMPUSES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="club-category">Category</Label>
                      <select
                        id="club-category"
                        name="category"
                        defaultValue="Technical"
                        className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                      >
                        {CLUB_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="head-id">Initial Co-Head (SRN or Email)</Label>
                    <Input
                      id="head-id"
                      name="initialHeadIdentifier"
                      required
                      placeholder="PES1UG24CS042"
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={createPending}>
                    {createPending ? "Creating..." : "Create Club"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Emergency Head Override</CardTitle>
                <CardDescription>
                  Assign a new Co-Head if leadership graduated or left.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form action={overrideFormAction} className="space-y-3">
                  {overrideState.error && (
                    <p className="text-xs font-medium text-red-600">
                      {overrideState.error}
                    </p>
                  )}
                  {overrideState.message && (
                    <p className="text-xs font-medium text-emerald-600">
                      {overrideState.message}
                    </p>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor="override-club">Club</Label>
                    <select
                      id="override-club"
                      name="clubId"
                      required
                      className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      {clubs.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.campus})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="override-user">New Co-Head (SRN or Email)</Label>
                    <Input
                      id="override-user"
                      name="identifier"
                      required
                      placeholder="PES1UG24CS042"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input type="checkbox" name="replaceExisting" />
                    Revoke existing Co-Head roles during override
                  </label>
                  <Button
                    type="submit"
                    variant="outline"
                    className="w-full"
                    disabled={overridePending || clubs.length === 0}
                  >
                    {overridePending ? "Applying..." : "Apply Head Override"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === "users" && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle>PESU Accounts &amp; Guarded Impersonation</CardTitle>
              <CardDescription>
                Reset passwords, moderate accounts, or impersonate a student (30m
                dual-audited session).
              </CardDescription>
            </div>
            <Input
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Search SRN, name, or email..."
              className="max-w-xs"
            />
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
                  <th className="py-2 pr-3">Student</th>
                  <th className="py-2 pr-3">SRN</th>
                  <th className="py-2 pr-3">Profile</th>
                  <th className="py-2 pr-3">Flags</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-3">
                      <p className="font-medium">{u.fullName}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs">
                      {u.srn ?? "—"}
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600 dark:text-slate-400">
                      {u.campus} · {u.branch} · Sem {u.semester}
                    </td>
                    <td className="py-3 pr-3 space-x-1">
                      {u.isSuperAdmin && <Badge>Super-Admin</Badge>}
                      {u.isBanned && <Badge variant="destructive">Banned</Badge>}
                      {u.anonymizedAt && (
                        <Badge variant="secondary">Anonymized</Badge>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={Boolean(u.anonymizedAt)}
                          onClick={() => handleResetPassword(u.id, u.fullName)}
                        >
                          Reset Password
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={u.isSuperAdmin}
                          onClick={() => handleToggleBan(u.id, u.isBanned)}
                        >
                          {u.isBanned ? "Unban" : "Ban"}
                        </Button>
                        <form action="/api/admin/impersonation" method="POST">
                          <input type="hidden" name="intent" value="start" />
                          <input type="hidden" name="targetUserId" value={u.id} />
                          <Button
                            type="submit"
                            size="sm"
                            variant="destructive"
                            disabled={
                              u.isSuperAdmin || u.isBanned || Boolean(u.anonymizedAt)
                            }
                          >
                            Impersonate
                          </Button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {tab === "audit" && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle>Global Immutable Audit Log</CardTitle>
              <CardDescription>
                Latest 100 security, RBAC, recruitment decision, and impersonation
                events.
              </CardDescription>
            </div>
            <Input
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder="Filter by action, actor, or club..."
              className="max-w-xs"
            />
          </CardHeader>
          <CardContent className="space-y-2">
            {filteredLogs.length === 0 ? (
              <p className="text-sm text-slate-500">No audit entries yet.</p>
            ) : (
              filteredLogs.map((log) => (
                <details
                  key={log.id}
                  className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-medium">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{log.action}</Badge>
                      <span>{log.actorName}</span>
                      {log.impersonatedName && (
                        <Badge variant="destructive">
                          as {log.impersonatedName}
                        </Badge>
                      )}
                      {log.clubName && (
                        <span className="text-slate-500">· {log.clubName}</span>
                      )}
                    </div>
                    <span className="text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </summary>
                  <pre className="mt-2 overflow-x-auto rounded bg-slate-100 p-2 text-[11px] dark:bg-slate-950">
                    {JSON.stringify(log.diffJson, null, 2)}
                  </pre>
                </details>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === "privacy" && (
        <Card>
          <CardHeader>
            <CardTitle>Archived Drives — 6-Month DPDP PII Retention</CardTitle>
            <CardDescription>
              Purge non-accepted application form answers and reschedule notes
              once an archived drive reaches its 6-month purge date.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {archivedDrives.length === 0 ? (
              <p className="text-sm text-slate-500">
                No archived recruitment drives yet.
              </p>
            ) : (
              archivedDrives.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{d.title}</span>
                      <Badge variant="outline">{d.clubName}</Badge>
                      <Badge variant={d.purgeReady ? "warning" : "secondary"}>
                        {d.purgeReady ? "Purge Eligible" : "Retention Window"}
                      </Badge>
                    </div>
                    <p className="text-slate-500">
                      Archived:{" "}
                      {d.archivedAtIso
                        ? new Date(d.archivedAtIso).toLocaleDateString("en-IN")
                        : "N/A"}{" "}
                      · Purge due:{" "}
                      {d.dpdpPurgeDueAtIso
                        ? new Date(d.dpdpPurgeDueAtIso).toLocaleDateString(
                            "en-IN",
                          )
                        : "Not scheduled"}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant={d.purgeReady ? "destructive" : "outline"}
                    disabled={!d.purgeReady}
                    onClick={() => handlePurgeDrive(d.id)}
                  >
                    Purge Non-Accepted PII
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
