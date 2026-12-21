"use server";

import crypto from "node:crypto";
import { and, eq, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  clubDomains,
  clubMembers,
  clubRolePermissions,
  clubRoles,
  clubs,
  memberRoleAssignments,
  profiles,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { createAdminSupabaseClient } from "@/lib/auth/supabase-server";
import { PRESET_CLUB_ROLES } from "@/lib/rbac/constants";
import { assertSuperAdmin } from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";
import {
  createClubSchema,
  isValidClubDeleteConfirmation,
} from "@/lib/security/club-validators";
import { normalizeSrn } from "@/lib/security/validators";

export interface AdminActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  tempPassword?: string;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

async function findUserBySrnOrEmail(identifier: string) {
  const clean = identifier.trim();
  const normalizedSrn = normalizeSrn(clean);
  const lowerEmail = clean.toLowerCase();

  const [user] = await dbAdmin
    .select()
    .from(profiles)
    .where(or(eq(profiles.srn, normalizedSrn), eq(profiles.email, lowerEmail)))
    .limit(1);

  return user ?? null;
}

export async function createClubAction(
  _prev: AdminActionResult,
  formData: FormData,
): Promise<AdminActionResult> {
  const ctx = await getAuthContext();
  try {
    assertSuperAdmin(ctx);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const parsed = createClubSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    category: formData.get("category"),
    campus: formData.get("campus"),
    tagline: formData.get("tagline") ?? "",
    initialHeadIdentifier: formData.get("initialHeadIdentifier"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid club details",
    };
  }

  const data = parsed.data;
  const existing = await dbAdmin
    .select({ id: clubs.id })
    .from(clubs)
    .where(eq(clubs.slug, data.slug))
    .limit(1);

  if (existing[0]) {
    return { ok: false, error: `Slug "${data.slug}" is already taken.` };
  }

  const headUser = await findUserBySrnOrEmail(data.initialHeadIdentifier);
  if (!headUser || headUser.isBanned || headUser.anonymizedAt) {
    return {
      ok: false,
      error:
        "No active student found with that SRN or email. Ask them to sign up first.",
    };
  }

  const createdClub = await dbAdmin.transaction(async (tx) => {
    const [club] = await tx
      .insert(clubs)
      .values({
        name: data.name,
        slug: data.slug,
        category: data.category,
        campus: data.campus,
        tagline: data.tagline || null,
        createdBy: ctx.realActorId,
      })
      .returning();

    await tx.insert(clubDomains).values({
      clubId: club.id,
      name: "General",
      slug: "general",
      description: "Core club operations",
      sortOrder: 0,
    });

    let headRoleId: string | undefined;
    for (const preset of PRESET_CLUB_ROLES) {
      const [role] = await tx
        .insert(clubRoles)
        .values({
          clubId: club.id,
          name: preset.name,
          slug: preset.slug,
          rank: preset.rank,
          isSystem: preset.isSystem,
        })
        .returning({ id: clubRoles.id });

      if (preset.slug === "head") headRoleId = role.id;

      if (preset.permissions.length > 0) {
        await tx.insert(clubRolePermissions).values(
          preset.permissions.map((perm) => ({
            roleId: role.id,
            permissionKey: perm,
          })),
        );
      }
    }

    if (!headRoleId) {
      throw new Error("Missing preset head role");
    }

    const [member] = await tx
      .insert(clubMembers)
      .values({
        clubId: club.id,
        userId: headUser.id,
        status: "ACTIVE",
      })
      .returning({ id: clubMembers.id });

    await tx.insert(memberRoleAssignments).values({
      clubMemberId: member.id,
      clubRoleId: headRoleId,
      assignedBy: ctx.realActorId,
    });

    return club;
  });

  await appendAuditLog({
    clubId: createdClub.id,
    actorUserId: ctx.realActorId,
    action: "admin.club.create",
    targetType: "club",
    targetId: createdClub.id,
    diffJson: {
      slug: createdClub.slug,
      initialHeadId: headUser.id,
      initialHeadSrn: headUser.srn,
    },
    ip: await clientIp(),
  });

  revalidatePath("/admin");
  revalidatePath("/clubs");
  return {
    ok: true,
    message: `Created ${createdClub.name} (/c/${createdClub.slug}) with ${headUser.fullName} as Co-Head.`,
  };
}

export async function toggleClubStatusAction(
  clubId: string,
  nextStatus: "ACTIVE" | "SUSPENDED",
): Promise<AdminActionResult> {
  const ctx = await getAuthContext();
  try {
    assertSuperAdmin(ctx);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  await dbAdmin
    .update(clubs)
    .set({ status: nextStatus, updatedAt: new Date() })
    .where(eq(clubs.id, clubId));

  await appendAuditLog({
    clubId,
    actorUserId: ctx.realActorId,
    action: "admin.club.suspend",
    targetType: "club",
    targetId: clubId,
    diffJson: { status: nextStatus },
    ip: await clientIp(),
  });

  revalidatePath("/admin");
  revalidatePath("/clubs");
  return { ok: true, message: `Club status updated to ${nextStatus}.` };
}

export async function deleteClubAction(
  clubId: string,
  confirmSlug: string,
): Promise<AdminActionResult> {
  const ctx = await getAuthContext();
  try {
    assertSuperAdmin(ctx);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const parsedId = z.string().uuid().safeParse(clubId);
  if (!parsedId.success) {
    return { ok: false, error: "Invalid club ID." };
  }

  const [club] = await dbAdmin
    .select({
      id: clubs.id,
      name: clubs.name,
      slug: clubs.slug,
      campus: clubs.campus,
      category: clubs.category,
    })
    .from(clubs)
    .where(eq(clubs.id, parsedId.data))
    .limit(1);

  if (!club) {
    return { ok: false, error: "Club not found." };
  }

  if (!isValidClubDeleteConfirmation(club.slug, confirmSlug)) {
    return {
      ok: false,
      error: `Type "${club.slug}" to confirm permanent deletion.`,
    };
  }

  await dbAdmin.transaction(async (tx) => {
    // Bypass last-Co-Head trigger so cascading deletes on club_members succeed.
    await tx.execute(sql`select set_config('app.bypass_cohead_guard', 'on', true)`);
    await tx.delete(clubs).where(eq(clubs.id, club.id));
  });

  try {
    const adminSupabase = createAdminSupabaseClient();
    const { data: files } = await adminSupabase.storage
      .from("club-assets")
      .list(club.id);
    if (files && files.length > 0) {
      await adminSupabase.storage
        .from("club-assets")
        .remove(files.map((f) => `${club.id}/${f.name}`));
    }
  } catch {
    // Best-effort storage cleanup; never fail club deletion.
  }

  await appendAuditLog({
    clubId: null,
    actorUserId: ctx.realActorId,
    action: "admin.club.delete",
    targetType: "club",
    targetId: club.id,
    diffJson: {
      name: club.name,
      slug: club.slug,
      campus: club.campus,
      category: club.category,
    },
    ip: await clientIp(),
  });

  revalidatePath("/admin");
  revalidatePath("/clubs");
  revalidatePath("/dashboard");
  revalidatePath(`/c/${club.slug}`);
  return {
    ok: true,
    message: `Permanently deleted ${club.name} (/c/${club.slug}).`,
  };
}

export async function emergencyHeadOverrideAction(
  _prev: AdminActionResult,
  formData: FormData,
): Promise<AdminActionResult> {
  const ctx = await getAuthContext();
  try {
    assertSuperAdmin(ctx);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const clubId = String(formData.get("clubId") ?? "");
  const identifier = String(formData.get("identifier") ?? "");
  const replaceExisting = formData.get("replaceExisting") === "on";

  const targetUser = await findUserBySrnOrEmail(identifier);
  if (!targetUser || targetUser.isBanned || targetUser.anonymizedAt) {
    return { ok: false, error: "Active user not found for that SRN or email." };
  }

  const [headRole] = await dbAdmin
    .select()
    .from(clubRoles)
    .where(and(eq(clubRoles.clubId, clubId), eq(clubRoles.slug, "head")))
    .limit(1);

  if (!headRole) {
    return { ok: false, error: "Club Head role not found." };
  }

  await dbAdmin.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.bypass_cohead_guard', 'on', true)`);

    if (replaceExisting) {
      const existingHeadMembers = await tx
        .select({ assignmentId: memberRoleAssignments.id })
        .from(memberRoleAssignments)
        .innerJoin(
          clubMembers,
          eq(memberRoleAssignments.clubMemberId, clubMembers.id),
        )
        .where(
          and(
            eq(clubMembers.clubId, clubId),
            eq(memberRoleAssignments.clubRoleId, headRole.id),
          ),
        );

      for (const row of existingHeadMembers) {
        await tx
          .delete(memberRoleAssignments)
          .where(eq(memberRoleAssignments.id, row.assignmentId));
      }
    }

    const [existingMember] = await tx
      .select()
      .from(clubMembers)
      .where(
        and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, targetUser.id)),
      )
      .limit(1);

    let memberId = existingMember?.id;
    if (!memberId) {
      const [inserted] = await tx
        .insert(clubMembers)
        .values({ clubId, userId: targetUser.id, status: "ACTIVE" })
        .returning({ id: clubMembers.id });
      memberId = inserted.id;
    } else if (existingMember.status !== "ACTIVE") {
      await tx
        .update(clubMembers)
        .set({ status: "ACTIVE", updatedAt: new Date() })
        .where(eq(clubMembers.id, memberId));
    }

    const alreadyHead = await tx
      .select({ id: memberRoleAssignments.id })
      .from(memberRoleAssignments)
      .where(
        and(
          eq(memberRoleAssignments.clubMemberId, memberId),
          eq(memberRoleAssignments.clubRoleId, headRole.id),
        ),
      )
      .limit(1);

    if (!alreadyHead[0]) {
      await tx.insert(memberRoleAssignments).values({
        clubMemberId: memberId,
        clubRoleId: headRole.id,
        assignedBy: ctx.realActorId,
      });
    }
  });

  await appendAuditLog({
    clubId,
    actorUserId: ctx.realActorId,
    action: "admin.head.override",
    targetType: "user",
    targetId: targetUser.id,
    diffJson: { newHeadSrn: targetUser.srn, replaceExisting },
    ip: await clientIp(),
  });

  revalidatePath("/admin");
  return {
    ok: true,
    message: `${targetUser.fullName} assigned as Co-Head.`,
  };
}

export async function toggleUserBanAction(
  userId: string,
  ban: boolean,
): Promise<AdminActionResult> {
  const ctx = await getAuthContext();
  try {
    assertSuperAdmin(ctx);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [target] = await dbAdmin
    .select()
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  if (!target || target.isSuperAdmin) {
    return { ok: false, error: "Cannot ban a Super-Admin or missing user." };
  }

  await dbAdmin
    .update(profiles)
    .set({ isBanned: ban, updatedAt: new Date() })
    .where(eq(profiles.id, userId));

  await appendAuditLog({
    actorUserId: ctx.realActorId,
    action: "admin.user.ban",
    targetType: "user",
    targetId: userId,
    diffJson: { isBanned: ban, srn: target.srn },
    ip: await clientIp(),
  });

  revalidatePath("/admin");
  return {
    ok: true,
    message: ban ? `${target.fullName} banned.` : `${target.fullName} unbanned.`,
  };
}

export async function resetUserPasswordAction(
  userId: string,
): Promise<AdminActionResult> {
  const ctx = await getAuthContext();
  try {
    assertSuperAdmin(ctx);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [target] = await dbAdmin
    .select()
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  if (!target || target.anonymizedAt) {
    return { ok: false, error: "User not found." };
  }

  const tempPassword = `Pesu!${crypto.randomBytes(6).toString("base64url")}`;
  const adminClient = createAdminSupabaseClient();
  const { error } = await adminClient.auth.admin.updateUserById(userId, {
    password: tempPassword,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  await appendAuditLog({
    actorUserId: ctx.realActorId,
    action: "admin.user.password_reset",
    targetType: "user",
    targetId: userId,
    diffJson: { srn: target.srn },
    ip: await clientIp(),
  });

  return {
    ok: true,
    tempPassword,
    message: `Temporary password generated for ${target.fullName}. Share securely.`,
  };
}
