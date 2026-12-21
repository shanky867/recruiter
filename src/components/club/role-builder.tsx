"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteCustomRoleAction, upsertCustomRoleAction } from "@/actions/roles";
import {
  PERMISSION_DETAILS,
  PERMISSIONS,
  type PermissionKey,
} from "@/lib/rbac/constants";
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

export interface RoleWithPermissionsRow {
  id: string;
  name: string;
  slug: string;
  rank: number;
  isSystem: boolean;
  permissions: PermissionKey[];
}

interface RoleBuilderProps {
  clubId: string;
  clubSlug: string;
  actorMaxRank: number;
  actorClubWidePermissions: PermissionKey[];
  roles: RoleWithPermissionsRow[];
}

const ASSIGNABLE_PERMISSIONS = PERMISSIONS.filter(
  (p) => p !== "club.ownership.transfer",
);

export function RoleBuilder({
  clubId,
  clubSlug,
  actorMaxRank,
  actorClubWidePermissions,
  roles,
}: RoleBuilderProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editingIsSystem, setEditingIsSystem] = useState(false);
  const [name, setName] = useState("");
  const [rank, setRank] = useState(Math.min(35, Math.max(1, actorMaxRank - 1)));
  const [selectedPerms, setSelectedPerms] = useState<Set<PermissionKey>>(
    new Set(["club.directory.view"]),
  );
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const actorPermSet = new Set(actorClubWidePermissions);
  const maxEditableRank = Math.max(1, actorMaxRank - 1);

  function resetForm() {
    setEditingRoleId(null);
    setEditingIsSystem(false);
    setName("");
    setRank(Math.min(35, maxEditableRank));
    setSelectedPerms(new Set(["club.directory.view"]));
  }

  function startEdit(role: RoleWithPermissionsRow) {
    setEditingRoleId(role.id);
    setEditingIsSystem(role.isSystem);
    setName(role.name);
    setRank(Math.min(role.rank, maxEditableRank));
    setSelectedPerms(new Set(role.permissions));
    setFeedback(null);
  }

  function togglePerm(perm: PermissionKey) {
    setSelectedPerms((prev) => {
      const next = new Set(prev);
      if (next.has(perm)) next.delete(perm);
      else next.add(perm);
      return next;
    });
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertCustomRoleAction({
        clubId,
        clubSlug,
        roleId: editingRoleId ?? undefined,
        name,
        rank,
        permissions: Array.from(selectedPerms),
      });
      if (!res.ok) {
        setFeedback({ ok: false, message: res.error ?? "Failed to save role." });
        return;
      }
      setFeedback({ ok: true, message: res.message ?? "Saved." });
      resetForm();
      router.refresh();
    });
  }

  function handleDelete(roleId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteCustomRoleAction({ clubId, clubSlug, roleId });
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.error ?? "Failed to delete role.",
        });
        return;
      }
      if (editingRoleId === roleId) resetForm();
      setFeedback({ ok: true, message: res.message ?? "Deleted." });
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Custom Role &amp; Permission Builder</CardTitle>
            <CardDescription>
              Create custom roles or tune permissions strictly below your rank (
              {actorMaxRank}). Permissions apply immediately across all members
              assigned that role.
            </CardDescription>
          </div>
          {editingRoleId && (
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
      </CardHeader>
      <CardContent className="space-y-6">
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="role-name">
                {editingRoleId
                  ? editingIsSystem
                    ? "Role Name (System Lock)"
                    : "Edit Role Name"
                  : "New Custom Role Name"}
              </Label>
              <Input
                id="role-name"
                required
                minLength={2}
                maxLength={50}
                disabled={editingIsSystem}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tech Coordinator"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="role-rank">
                Hierarchy Rank (1–{maxEditableRank})
              </Label>
              <Input
                id="role-rank"
                type="number"
                required
                min={1}
                max={maxEditableRank}
                disabled={editingIsSystem}
                value={rank}
                onChange={(e) => setRank(Number(e.target.value) || 1)}
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <Label>Permissions (What This Role Can Do)</Label>
              <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                Pick the actions members with this role are allowed to perform.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ASSIGNABLE_PERMISSIONS.map((perm) => {
                const allowed = actorMaxRank === 100 || actorPermSet.has(perm);
                const detail = PERMISSION_DETAILS[perm];
                return (
                  <label
                    key={perm}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 transition-colors hover:border-[var(--border-strong)] ${
                      selectedPerms.has(perm) ? "border-[var(--accent)]" : ""
                    } ${!allowed ? "cursor-not-allowed opacity-45" : ""}`}
                  >
                    <input
                      type="checkbox"
                      disabled={!allowed}
                      checked={selectedPerms.has(perm)}
                      onChange={() => togglePerm(perm)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold leading-snug text-[var(--fg)]">
                        {detail.label}
                      </p>
                      <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">
                        {detail.description}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--fg-subtle)]">
                        {perm}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <Button type="submit" size="sm" disabled={isPending}>
            {isPending
              ? "Saving..."
              : editingRoleId
                ? "Save Role Permissions"
                : "Create Custom Role"}
          </Button>
        </form>

        {feedback && (
          <p
            className={`rounded-lg px-3 py-2 text-xs ${
              feedback.ok
                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
            }`}
          >
            {feedback.message}
          </p>
        )}

        <div className="space-y-2">
          {roles.map((r) => {
            const canEdit = r.rank < actorMaxRank;
            return (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{r.name}</span>
                    <Badge variant="outline">Rank {r.rank}</Badge>
                    {r.isSystem ? (
                      <Badge variant="secondary">System</Badge>
                    ) : (
                      <Badge variant="default">Custom</Badge>
                    )}
                    <span className="text-slate-500">
                      {r.permissions.length} permission(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--fg-muted)]">
                    {r.permissions.length > 0
                      ? r.permissions.map((p) => PERMISSION_DETAILS[p].label).join(" · ")
                      : "No permissions assigned"}
                  </p>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => startEdit(r)}
                    >
                      Edit
                    </Button>
                    {!r.isSystem && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isPending}
                        onClick={() => handleDelete(r.id)}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
