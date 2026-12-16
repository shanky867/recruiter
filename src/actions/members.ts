"use server";

import { and, eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { dbAdmin } from "@/db";
import {
  clubMembers,
  clubRoles,
  memberRoleAssignments,
  profiles,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { createServerSupabaseClient } from "@/lib/auth/supabase-server";
import { canManageRoleRank } from "@/lib/rbac/constants";
import {
  assertClubPermission,
  assertNotImpersonating,
  getUserClubAccess,
} from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";
import { memberStatusSchema } from "@/lib/security/club-validators";
import { normalizeSrn } from "@/lib/security/validators";

export interface MemberActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

async function findActiveUser(identifier: string) {
  const clean = identifier.trim();
  const [user] = await dbAdmin
    .select()
    .from(profiles)
    .where(
      or(
        eq(profiles.srn, normalizeSrn(clean)),
        eq(profiles.email, clean.toLowerCase()),
      ),
    )
    .limit(1);

  if (!user || user.isBanned || user.anonymizedAt) return null;
  return user;
}

export async function addMemberAction(
  _prev: MemberActionResult,
  formData: FormData,
): Promise<MemberActionResult> {
  const clubId = String(formData.get("clubId") ?? "");
  const identifier = String(formData.get("identifier") ?? "");
  const roleId = String(formData.get("roleId") ?? "");
  const domainRaw = String(formData.get("domainId") ?? "").trim();
  const scopeDomainId = domainRaw === "" ? null : domainRaw;

  const ctx = await getAuthContext();
  let actorAccess;
  try {
    actorAccess = await assertClubPermission(ctx, clubId, "club.members.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const targetUser = await findActiveUser(identifier);
  if (!targetUser) {
    return {
      ok: false,
      error: "No active PESU user found for that SRN or email.",
    };
  }

  const [role] = await dbAdmin
    .select()
    .from(clubRoles)
    .where(and(eq(clubRoles.id, roleId), eq(clubRoles.clubId, clubId)))
    .limit(1);

  if (!role) {
    return { ok: false, error: "Selected role not found in this club." };
  }

  if (!canManageRoleRank(actorAccess.maxRank, role.rank)) {
    return {
      ok: false,
      error: "You cannot assign a role equal to or above your own rank.",
    };
  }

  await dbAdmin.transaction(async (tx) => {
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
        .values({
          clubId,
          userId: targetUser.id,
          primaryDomainId: scopeDomainId,
          status: "ACTIVE",
        })
        .returning({ id: clubMembers.id });
      memberId = inserted.id;
    } else {
      await tx
        .update(clubMembers)
        .set({
          status: "ACTIVE",
          primaryDomainId: scopeDomainId ?? existingMember.primaryDomainId,
          updatedAt: new Date(),
        })
        .where(eq(clubMembers.id, memberId));
    }

    const existingAssign = await tx
      .select({ id: memberRoleAssignments.id })
      .from(memberRoleAssignments)
      .where(
        and(
          eq(memberRoleAssignments.clubMemberId, memberId),
          eq(memberRoleAssignments.clubRoleId, role.id),
        ),
      )
      .limit(1);

    if (!existingAssign[0]) {
      await tx.insert(memberRoleAssignments).values({
        clubMemberId: memberId,
        clubRoleId: role.id,
        scopeDomainId,
        assignedBy: ctx!.effectiveUserId,
      });
    }
  });

  await appendAuditLog({
    clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "member.add",
    targetType: "user",
    targetId: targetUser.id,
    diffJson: { roleSlug: role.slug, scopeDomainId, srn: targetUser.srn },
    ip: await clientIp(),
  });

  revalidatePath("/club");
  return { ok: true, message: `${targetUser.fullName} added as ${role.name}.` };
}

export async function updateMemberStatusAction(
  clubId: string,
  memberId: string,
  nextStatusRaw: string,
): Promise<MemberActionResult> {
  const statusParsed = memberStatusSchema.safeParse(nextStatusRaw);
  if (!statusParsed.success) {
    return { ok: false, error: "Invalid member status." };
  }

  const ctx = await getAuthContext();
  let actorAccess;
  try {
    actorAccess = await assertClubPermission(ctx, clubId, "club.members.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [targetMember] = await dbAdmin
    .select()
    .from(clubMembers)
    .where(and(eq(clubMembers.id, memberId), eq(clubMembers.clubId, clubId)))
    .limit(1);

  if (!targetMember) {
    return { ok: false, error: "Member not found." };
  }

  const targetAccess = await getUserClubAccess(targetMember.userId, clubId);
  if (
    targetAccess &&
    targetMember.userId !== ctx!.effectiveUserId &&
    !canManageRoleRank(actorAccess.maxRank, targetAccess.maxRank)
  ) {
    return {
      ok: false,
      error: "Cannot change status of a peer or higher-ranked member.",
    };
  }

  try {
    await dbAdmin
      .update(clubMembers)
      .set({ status: statusParsed.data, updatedAt: new Date() })
      .where(eq(clubMembers.id, memberId));
  } catch (e) {
    return {
      ok: false,
      error:
        (e as Error).message ||
        "Cannot remove or deactivate the last active Co-Head.",
    };
  }

  await appendAuditLog({
    clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "member.status_change",
    targetType: "club_member",
    targetId: memberId,
    diffJson: { from: targetMember.status, to: statusParsed.data },
    ip: await clientIp(),
  });

  revalidatePath("/club");
  return { ok: true, message: `Member status updated to ${statusParsed.data}.` };
}

export async function assignMemberRoleAction(
  clubId: string,
  memberId: string,
  roleId: string,
  scopeDomainId: string | null,
): Promise<MemberActionResult> {
  const ctx = await getAuthContext();
  let actorAccess;
  try {
    actorAccess = await assertClubPermission(ctx, clubId, "club.roles.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [role] = await dbAdmin
    .select()
    .from(clubRoles)
    .where(and(eq(clubRoles.id, roleId), eq(clubRoles.clubId, clubId)))
    .limit(1);

  if (!role || !canManageRoleRank(actorAccess.maxRank, role.rank)) {
    return {
      ok: false,
      error: "Cannot assign a role equal to or above your own rank.",
    };
  }

  await dbAdmin
    .insert(memberRoleAssignments)
    .values({
      clubMemberId: memberId,
      clubRoleId: role.id,
      scopeDomainId: scopeDomainId || null,
      assignedBy: ctx!.effectiveUserId,
    })
    .onConflictDoNothing();

  await appendAuditLog({
    clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "rbac.role.assign",
    targetType: "club_member",
    targetId: memberId,
    diffJson: { roleSlug: role.slug, scopeDomainId },
    ip: await clientIp(),
  });

  revalidatePath("/club");
  return { ok: true, message: `Assigned ${role.name}.` };
}

export async function revokeMemberRoleAction(
  clubId: string,
  assignmentId: string,
): Promise<MemberActionResult> {
  const ctx = await getAuthContext();
  let actorAccess;
  try {
    actorAccess = await assertClubPermission(ctx, clubId, "club.roles.manage");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [row] = await dbAdmin
    .select({
      id: memberRoleAssignments.id,
      roleRank: clubRoles.rank,
      roleSlug: clubRoles.slug,
      memberId: clubMembers.id,
    })
    .from(memberRoleAssignments)
    .innerJoin(clubRoles, eq(memberRoleAssignments.clubRoleId, clubRoles.id))
    .innerJoin(
      clubMembers,
      eq(memberRoleAssignments.clubMemberId, clubMembers.id),
    )
    .where(
      and(
        eq(memberRoleAssignments.id, assignmentId),
        eq(clubMembers.clubId, clubId),
      ),
    )
    .limit(1);

  if (!row) {
    return { ok: false, error: "Role assignment not found." };
  }

  if (!canManageRoleRank(actorAccess.maxRank, row.roleRank)) {
    return {
      ok: false,
      error: "Cannot revoke a role equal to or above your own rank.",
    };
  }

  try {
    await dbAdmin
      .delete(memberRoleAssignments)
      .where(eq(memberRoleAssignments.id, assignmentId));
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  await appendAuditLog({
    clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "rbac.role.revoke",
    targetType: "club_member",
    targetId: row.memberId,
    diffJson: { roleSlug: row.roleSlug },
    ip: await clientIp(),
  });

  revalidatePath("/club");
  return { ok: true, message: "Role removed." };
}

async function verifyCallerPassword(email: string, password: string): Promise<boolean> {
  if (!password) return false;
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return !error;
}

export async function promoteCoHeadAction(
  _prev: MemberActionResult,
  formData: FormData,
): Promise<MemberActionResult> {
  const clubId = String(formData.get("clubId") ?? "");
  const targetMemberId = String(formData.get("targetMemberId") ?? "");
  const password = String(formData.get("password") ?? "");

  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Co-Head promotion");
    await assertClubPermission(ctx, clubId, "club.ownership.transfer");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (!(await verifyCallerPassword(ctx.profile.email, password))) {
    return { ok: false, error: "Incorrect password confirmation." };
  }

  const [headRole] = await dbAdmin
    .select()
    .from(clubRoles)
    .where(and(eq(clubRoles.clubId, clubId), eq(clubRoles.slug, "head")))
    .limit(1);

  if (!headRole) return { ok: false, error: "Head role missing." };

  await dbAdmin
    .insert(memberRoleAssignments)
    .values({
      clubMemberId: targetMemberId,
      clubRoleId: headRole.id,
      assignedBy: ctx.realActorId,
    })
    .onConflictDoNothing();

  await appendAuditLog({
    clubId,
    actorUserId: ctx.realActorId,
    action: "club.cohead.promote",
    targetType: "club_member",
    targetId: targetMemberId,
    ip: await clientIp(),
  });

  revalidatePath("/club");
  return { ok: true, message: "Member promoted to Co-Head." };
}

export async function transferOwnershipAction(
  _prev: MemberActionResult,
  formData: FormData,
): Promise<MemberActionResult> {
  const clubId = String(formData.get("clubId") ?? "");
  const successorMemberId = String(formData.get("successorMemberId") ?? "");
  const postTransferStatus = String(
    formData.get("postTransferStatus") ?? "CORE",
  );
  const password = String(formData.get("password") ?? "");

  const ctx = await getAuthContext();
  try {
    assertNotImpersonating(ctx, "Ownership transfer");
    await assertClubPermission(ctx, clubId, "club.ownership.transfer");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  if (!(await verifyCallerPassword(ctx.profile.email, password))) {
    return { ok: false, error: "Incorrect password confirmation." };
  }

  const [callerMember] = await dbAdmin
    .select()
    .from(clubMembers)
    .where(
      and(
        eq(clubMembers.clubId, clubId),
        eq(clubMembers.userId, ctx.effectiveUserId),
      ),
    )
    .limit(1);

  if (!callerMember || callerMember.id === successorMemberId) {
    return {
      ok: false,
      error: "Select another active club member as successor.",
    };
  }

  const roles = await dbAdmin
    .select()
    .from(clubRoles)
    .where(eq(clubRoles.clubId, clubId));

  const headRole = roles.find((r) => r.slug === "head");
  const coreRole = roles.find((r) => r.slug === "core-member");
  if (!headRole || !coreRole) {
    return { ok: false, error: "Required club roles missing." };
  }

  await dbAdmin.transaction(async (tx) => {
    // 1. Ensure successor is an active Co-Head first so the invariant >=1 Co-Head always holds
    await tx
      .update(clubMembers)
      .set({ status: "ACTIVE", updatedAt: new Date() })
      .where(eq(clubMembers.id, successorMemberId));

    await tx
      .insert(memberRoleAssignments)
      .values({
        clubMemberId: successorMemberId,
        clubRoleId: headRole.id,
        assignedBy: ctx.realActorId,
      })
      .onConflictDoNothing();

    // 2. Remove caller's Co-Head assignment and demote or mark ALUMNI
    await tx
      .delete(memberRoleAssignments)
      .where(
        and(
          eq(memberRoleAssignments.clubMemberId, callerMember.id),
          eq(memberRoleAssignments.clubRoleId, headRole.id),
        ),
      );

    if (postTransferStatus === "ALUMNI") {
      await tx
        .update(clubMembers)
        .set({ status: "ALUMNI", updatedAt: new Date() })
        .where(eq(clubMembers.id, callerMember.id));
    } else {
      await tx
        .insert(memberRoleAssignments)
        .values({
          clubMemberId: callerMember.id,
          clubRoleId: coreRole.id,
          assignedBy: ctx.realActorId,
        })
        .onConflictDoNothing();
    }
  });

  await appendAuditLog({
    clubId,
    actorUserId: ctx.realActorId,
    action: "club.ownership.transfer",
    targetType: "club_member",
    targetId: successorMemberId,
    diffJson: { previousCoHeadMemberId: callerMember.id, postTransferStatus },
    ip: await clientIp(),
  });

  revalidatePath("/club");
  return {
    ok: true,
    message: "Club ownership transferred successfully.",
  };
}
