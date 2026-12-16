"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  clubRolePermissions,
  clubRoles,
  drivePositions,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  canManageRoleRank,
  PERMISSIONS,
  validateCustomRolePermissions,
  type PermissionKey,
} from "@/lib/rbac/constants";
import { assertClubPermission } from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";

export interface RoleActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

const upsertRoleSchema = z.object({
  clubId: z.string().uuid(),
  clubSlug: z.string().min(1),
  roleId: z.string().uuid().optional(),
  name: z
    .string()
    .trim()
    .min(2, "Role name must be at least 2 characters")
    .max(50, "Role name max 50 characters"),
  rank: z.coerce.number().int().min(1).max(99),
  permissions: z.array(z.enum(PERMISSIONS)).default([]),
});

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

function slugifyRole(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "custom-role"
  );
}

export async function upsertCustomRoleAction(input: {
  clubId: string;
  clubSlug: string;
  roleId?: string;
  name: string;
  rank: number;
  permissions: PermissionKey[];
}): Promise<RoleActionResult> {
  const parsed = upsertRoleSchema.safeParse({
    ...input,
    permissions: Array.from(new Set(input.permissions)),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid role input.",
    };
  }
  const data = parsed.data;

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  let access;
  try {
    access = await assertClubPermission(ctx, data.clubId, "club.roles.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const check = validateCustomRolePermissions({
    actorMaxRank: access.maxRank,
    actorClubWidePermissions: access.clubWidePermissions,
    targetRank: data.rank,
    requestedPermissions: data.permissions,
  });
  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  if (data.roleId) {
    const [existing] = await dbAdmin
      .select()
      .from(clubRoles)
      .where(
        and(eq(clubRoles.id, data.roleId), eq(clubRoles.clubId, data.clubId)),
      )
      .limit(1);

    if (!existing) {
      return { ok: false, error: "Role not found." };
    }
    if (!canManageRoleRank(access.maxRank, existing.rank)) {
      return {
        ok: false,
        error: "Cannot modify a role equal to or above your rank.",
      };
    }

    await dbAdmin.transaction(async (tx) => {
      if (!existing.isSystem) {
        await tx
          .update(clubRoles)
          .set({ name: data.name, rank: data.rank })
          .where(eq(clubRoles.id, existing.id));
      }

      await tx
        .delete(clubRolePermissions)
        .where(eq(clubRolePermissions.roleId, existing.id));

      if (data.permissions.length > 0) {
        await tx.insert(clubRolePermissions).values(
          data.permissions.map((perm) => ({
            roleId: existing.id,
            permissionKey: perm,
          })),
        );
      }
    });

    await appendAuditLog({
      clubId: data.clubId,
      actorUserId: ctx.realActorId,
      impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
      action: "role.update",
      targetType: "club_role",
      targetId: existing.id,
      diffJson: {
        name: existing.isSystem ? existing.name : data.name,
        rank: existing.isSystem ? existing.rank : data.rank,
        permissions: data.permissions,
      },
      ip: await clientIp(),
    });

    revalidatePath(`/club/${data.clubSlug}/members`);
    return { ok: true, message: `Updated role "${existing.isSystem ? existing.name : data.name}".` };
  }

  const baseSlug = slugifyRole(data.name);
  const existingClubRoles = await dbAdmin
    .select({ slug: clubRoles.slug })
    .from(clubRoles)
    .where(eq(clubRoles.clubId, data.clubId));
  const usedSlugs = new Set(existingClubRoles.map((r) => r.slug));
  let finalSlug = baseSlug;
  let counter = 2;
  while (usedSlugs.has(finalSlug)) {
    finalSlug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const created = await dbAdmin.transaction(async (tx) => {
    const [role] = await tx
      .insert(clubRoles)
      .values({
        clubId: data.clubId,
        name: data.name,
        slug: finalSlug,
        rank: data.rank,
        isSystem: false,
      })
      .returning({ id: clubRoles.id });

    if (data.permissions.length > 0) {
      await tx.insert(clubRolePermissions).values(
        data.permissions.map((perm) => ({
          roleId: role.id,
          permissionKey: perm,
        })),
      );
    }

    return role;
  });

  await appendAuditLog({
    clubId: data.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "role.create",
    targetType: "club_role",
    targetId: created.id,
    diffJson: {
      name: data.name,
      slug: finalSlug,
      rank: data.rank,
      permissions: data.permissions,
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${data.clubSlug}/members`);
  return { ok: true, message: `Created custom role "${data.name}".` };
}

export async function deleteCustomRoleAction(input: {
  clubId: string;
  clubSlug: string;
  roleId: string;
}): Promise<RoleActionResult> {
  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  let access;
  try {
    access = await assertClubPermission(ctx, input.clubId, "club.roles.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [existing] = await dbAdmin
    .select()
    .from(clubRoles)
    .where(
      and(eq(clubRoles.id, input.roleId), eq(clubRoles.clubId, input.clubId)),
    )
    .limit(1);

  if (!existing) return { ok: false, error: "Role not found." };
  if (existing.isSystem) {
    return { ok: false, error: "Built-in system roles cannot be deleted." };
  }
  if (!canManageRoleRank(access.maxRank, existing.rank)) {
    return {
      ok: false,
      error: "Cannot delete a role equal to or above your rank.",
    };
  }

  const [usedInDrive] = await dbAdmin
    .select({ id: drivePositions.id })
    .from(drivePositions)
    .where(eq(drivePositions.targetRoleId, existing.id))
    .limit(1);

  if (usedInDrive) {
    return {
      ok: false,
      error:
        "This role is set as the target onboarding role on a recruitment position. Update that position first.",
    };
  }

  await dbAdmin.delete(clubRoles).where(eq(clubRoles.id, existing.id));

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "role.delete",
    targetType: "club_role",
    targetId: existing.id,
    diffJson: { name: existing.name, rank: existing.rank },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/members`);
  return { ok: true, message: `Deleted role "${existing.name}".` };
}
