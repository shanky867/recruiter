"use client";

import { useActionState, useState } from "react";
import {
  addMemberAction,
  assignMemberRoleAction,
  promoteCoHeadAction,
  revokeMemberRoleAction,
  transferOwnershipAction,
  updateMemberStatusAction,
  type MemberActionResult,
} from "@/actions/members";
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

export interface DirectoryMemberRow {
  memberId: string;
  userId: string;
  fullName: string;
  srn: string | null;
  campus: string;
  branch: string;
  semester: number;
  status: string;
  joinedAt: string;
  maxRank: number;
  assignments: Array<{
    assignmentId: string;
    roleId: string;
    roleName: string;
    roleSlug: string;
    roleRank: number;
    domainName: string | null;
  }>;
}

interface MembersManagerProps {
  clubId: string;
  actorMaxRank: number;
  actorUserId: string;
  isImpersonating: boolean;
  canManageMembers: boolean;
  canManageRoles: boolean;
  canTransferOwnership: boolean;
  roles: Array<{ id: string; name: string; slug: string; rank: number }>;
  domains: Array<{ id: string; name: string }>;
  members: DirectoryMemberRow[];
}

const INIT: MemberActionResult = { ok: false };

export function MembersManager({
  clubId,
  actorMaxRank,
  actorUserId,
  isImpersonating,
  canManageMembers,
  canManageRoles,
  canTransferOwnership,
  roles,
  domains,
  members,
}: MembersManagerProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [banner, setBanner] = useState<string | null>(null);
  const [assignRoleTarget, setAssignRoleTarget] = useState<string>("");
  const [selectedRoleId, setSelectedRoleId] = useState<string>(
    roles.find((r) => r.rank < actorMaxRank)?.id ?? "",
  );
  const [selectedDomainId, setSelectedDomainId] = useState<string>("");

  const [addState, addFormAction, addPending] = useActionState(
    addMemberAction,
    INIT,
  );
  const [promoteState, promoteFormAction, promotePending] = useActionState(
    promoteCoHeadAction,
    INIT,
  );
  const [transferState, transferFormAction, transferPending] = useActionState(
    transferOwnershipAction,
    INIT,
  );

  const assignableRoles = roles.filter((r) => r.rank < actorMaxRank);
  const coHeads = members.filter(
    (m) => m.status === "ACTIVE" && m.assignments.some((a) => a.roleRank === 100),
  );
  const nonCoHeadActiveMembers = members.filter(
    (m) => m.status === "ACTIVE" && !m.assignments.some((a) => a.roleRank === 100),
  );
  const transferCandidates = members.filter(
    (m) => m.status === "ACTIVE" && m.userId !== actorUserId,
  );

  const filtered = members.filter((m) => {
    if (statusFilter !== "ALL" && m.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.fullName.toLowerCase().includes(q) ||
      (m.srn?.toLowerCase().includes(q) ?? false)
    );
  });

  async function handleStatusChange(memberId: string, nextStatus: string) {
    const res = await updateMemberStatusAction(clubId, memberId, nextStatus);
    setBanner(res.message ?? res.error ?? null);
  }

  async function handleAssignRole(memberId: string) {
    if (!selectedRoleId) return;
    const res = await assignMemberRoleAction(
      clubId,
      memberId,
      selectedRoleId,
      selectedDomainId || null,
    );
    setBanner(res.message ?? res.error ?? null);
    setAssignRoleTarget("");
  }

  async function handleRevokeRole(assignmentId: string) {
    const res = await revokeMemberRoleAction(clubId, assignmentId);
    setBanner(res.message ?? res.error ?? null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Member Directory &amp; Roles
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage club members, multi-role assignments, and Co-Head leadership.
          </p>
        </div>
        <div className="flex gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or SRN..."
            className="w-56"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
            <option value="ALUMNI">ALUMNI</option>
            <option value="REMOVED">REMOVED</option>
          </select>
        </div>
      </div>

      {banner && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
          {banner}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Members ({filtered.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-3">Member</th>
                <th className="py-2 pr-3">Profile</th>
                <th className="py-2 pr-3">Roles &amp; Scope</th>
                <th className="py-2 pr-3">Status</th>
                {(canManageMembers || canManageRoles) && (
                  <th className="py-2 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((m) => (
                <tr key={m.memberId}>
                  <td className="py-3 pr-3">
                    <p className="font-medium">{m.fullName}</p>
                    <p className="font-mono text-xs text-slate-500">
                      {m.srn ?? "—"}
                    </p>
                  </td>
                  <td className="py-3 pr-3 text-xs text-slate-600 dark:text-slate-400">
                    {m.campus} · {m.branch} · Sem {m.semester}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex flex-wrap gap-1.5">
                      {m.assignments.map((a) => (
                        <Badge
                          key={a.assignmentId}
                          variant={a.roleRank === 100 ? "default" : "secondary"}
                          className="gap-1"
                        >
                          {a.roleName}
                          {a.domainName ? ` (${a.domainName})` : ""}
                          {canManageRoles && a.roleRank < actorMaxRank && (
                            <button
                              type="button"
                              onClick={() => handleRevokeRole(a.assignmentId)}
                              className="ml-1 text-[10px] hover:text-red-600"
                              aria-label={`Remove ${a.roleName}`}
                            >
                              ×
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                    {assignRoleTarget === m.memberId && canManageRoles && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <select
                          value={selectedRoleId}
                          onChange={(e) => setSelectedRoleId(e.target.value)}
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          {assignableRoles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} (Rank {r.rank})
                            </option>
                          ))}
                        </select>
                        <select
                          value={selectedDomainId}
                          onChange={(e) => setSelectedDomainId(e.target.value)}
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="">Club-wide</option>
                          {domains.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleAssignRole(m.memberId)}
                        >
                          Save
                        </Button>
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    <Badge
                      variant={
                        m.status === "ACTIVE"
                          ? "success"
                          : m.status === "REMOVED"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {m.status}
                    </Badge>
                  </td>
                  {(canManageMembers || canManageRoles) && (
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {canManageRoles && assignableRoles.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setAssignRoleTarget((prev) =>
                                prev === m.memberId ? "" : m.memberId,
                              )
                            }
                          >
                            + Role
                          </Button>
                        )}
                        {canManageMembers && m.maxRank < actorMaxRank && (
                          <select
                            aria-label={`Change status for ${m.fullName}`}
                            value={m.status}
                            onChange={(e) =>
                              handleStatusChange(m.memberId, e.target.value)
                            }
                            className="h-8 rounded border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="INACTIVE">INACTIVE</option>
                            <option value="ALUMNI">ALUMNI</option>
                            <option value="REMOVED">REMOVED</option>
                          </select>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {canManageMembers && assignableRoles.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Add Existing PESU Student to Club</CardTitle>
              <CardDescription>
                Manually onboard an already-registered student by SRN or email.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form action={addFormAction} className="space-y-3">
                <input type="hidden" name="clubId" value={clubId} />
                {addState.error && (
                  <p className="text-xs font-medium text-red-600">
                    {addState.error}
                  </p>
                )}
                {addState.message && (
                  <p className="text-xs font-medium text-emerald-600">
                    {addState.message}
                  </p>
                )}
                <div className="space-y-1">
                  <Label htmlFor="add-id">SRN or Email</Label>
                  <Input
                    id="add-id"
                    name="identifier"
                    required
                    placeholder="PES1UG24CS029"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="add-role">Role</Label>
                    <select
                      id="add-role"
                      name="roleId"
                      className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      {assignableRoles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="add-dom">Domain Scope</Label>
                    <select
                      id="add-dom"
                      name="domainId"
                      defaultValue=""
                      className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="">Club-wide</option>
                      {domains.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <Button type="submit" disabled={addPending}>
                  {addPending ? "Adding..." : "Add Member"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {canTransferOwnership && (
          <Card>
            <CardHeader>
              <CardTitle>Co-Head Leadership &amp; Ownership Transfer</CardTitle>
              <CardDescription>
                Active Co-Heads ({coHeads.length}):{" "}
                {coHeads.map((c) => c.fullName).join(", ")}. Clubs must always
                retain at least one active Co-Head.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {isImpersonating && (
                <div className="rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
                  Unavailable during Super-Admin impersonation.
                </div>
              )}

              <form action={promoteFormAction} className="space-y-2 border-b border-slate-200 pb-4 dark:border-slate-800">
                <input type="hidden" name="clubId" value={clubId} />
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Promote Additional Co-Head
                </p>
                {promoteState.error && (
                  <p className="text-xs text-red-600">{promoteState.error}</p>
                )}
                {promoteState.message && (
                  <p className="text-xs text-emerald-600">
                    {promoteState.message}
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    name="targetMemberId"
                    required
                    disabled={isImpersonating || nonCoHeadActiveMembers.length === 0}
                    className="flex h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    {nonCoHeadActiveMembers.length === 0 ? (
                      <option value="">No eligible members</option>
                    ) : (
                      nonCoHeadActiveMembers.map((m) => (
                        <option key={m.memberId} value={m.memberId}>
                          {m.fullName} ({m.srn})
                        </option>
                      ))
                    )}
                  </select>
                  <Input
                    type="password"
                    name="password"
                    required
                    disabled={isImpersonating}
                    placeholder="Confirm your password"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  variant="outline"
                  disabled={
                    isImpersonating ||
                    promotePending ||
                    nonCoHeadActiveMembers.length === 0
                  }
                >
                  Promote to Co-Head
                </Button>
              </form>

              <form action={transferFormAction} className="space-y-2">
                <input type="hidden" name="clubId" value={clubId} />
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Transfer Ownership &amp; Step Down
                </p>
                {transferState.error && (
                  <p className="text-xs text-red-600">{transferState.error}</p>
                )}
                {transferState.message && (
                  <p className="text-xs text-emerald-600">
                    {transferState.message}
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    name="successorMemberId"
                    required
                    disabled={isImpersonating || transferCandidates.length === 0}
                    className="flex h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    {transferCandidates.length === 0 ? (
                      <option value="">Add a member first</option>
                    ) : (
                      transferCandidates.map((m) => (
                        <option key={m.memberId} value={m.memberId}>
                          {m.fullName} ({m.srn})
                        </option>
                      ))
                    )}
                  </select>
                  <select
                    name="postTransferStatus"
                    defaultValue="CORE"
                    disabled={isImpersonating}
                    className="flex h-9 rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="CORE">Demote me to Core Member</option>
                    <option value="ALUMNI">Mark me as Alumni</option>
                  </select>
                </div>
                <Input
                  type="password"
                  name="password"
                  required
                  disabled={isImpersonating}
                  placeholder="Confirm your password to transfer"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="destructive"
                  disabled={
                    isImpersonating ||
                    transferPending ||
                    transferCandidates.length === 0
                  }
                >
                  Transfer Ownership &amp; Step Down
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
