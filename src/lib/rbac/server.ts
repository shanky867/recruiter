import { and, eq, inArray, ne } from "drizzle-orm";
import { dbAdmin } from "@/db";
import {
  applications,
  clubMembers,
  clubRolePermissions,
  clubRoles,
  clubs,
  memberRoleAssignments,
  recruitmentDrives,
} from "@/db/schema";
import type { AuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  resolveEffectivePermissions,
  type EffectiveClubAccess,
  type PermissionKey,
} from "@/lib/rbac/constants";

export class AuthorizationError extends Error {
  readonly status = 403;
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

/** Verify caller is a real (non-impersonating) Platform Super-Admin. */
export function assertSuperAdmin(ctx: AuthContext | null): asserts ctx is AuthContext {
  if (!ctx || !ctx.isSuperAdminEffective || ctx.isImpersonating) {
    throw new AuthorizationError("Super-Admin access required.");
  }
}

/** Hard-block sensitive account/ownership actions during Super-Admin impersonation. */
export function assertNotImpersonating(
  ctx: AuthContext | null,
  actionLabel: string,
): asserts ctx is AuthContext {
  if (!ctx) {
    throw new AuthorizationError("Authentication required.");
  }
  if (ctx.isImpersonating) {
    throw new AuthorizationError(
      `${actionLabel} is disabled while impersonating a user.`,
    );
  }
}

export async function getClubBySlug(slug: string) {
  const [club] = await dbAdmin
    .select()
    .from(clubs)
    .where(eq(clubs.slug, slug))
    .limit(1);
  return club ?? null;
}

export interface MemberClubAccess extends EffectiveClubAccess {
  memberId: string;
  status: string;
}

/**
 * Resolve active membership + additive permission union for `userId` inside `clubId`.
 */
export async function getUserClubAccess(
  userId: string,
  clubId: string,
): Promise<MemberClubAccess | null> {
  const [member] = await dbAdmin
    .select({ id: clubMembers.id, status: clubMembers.status })
    .from(clubMembers)
    .where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, userId)))
    .limit(1);

  if (!member || member.status !== "ACTIVE") {
    return null;
  }

  const assignments = await dbAdmin
    .select({
      roleId: clubRoles.id,
      rank: clubRoles.rank,
      scopeDomainId: memberRoleAssignments.scopeDomainId,
    })
    .from(memberRoleAssignments)
    .innerJoin(clubRoles, eq(memberRoleAssignments.clubRoleId, clubRoles.id))
    .where(eq(memberRoleAssignments.clubMemberId, member.id));

  if (assignments.length === 0) {
    return {
      memberId: member.id,
      status: member.status,
      maxRank: 0,
      clubWidePermissions: new Set(),
      domainPermissions: new Map(),
    };
  }

  const roleIds = Array.from(new Set(assignments.map((a) => a.roleId)));
  const permRows = await dbAdmin
    .select({
      roleId: clubRolePermissions.roleId,
      permissionKey: clubRolePermissions.permissionKey,
    })
    .from(clubRolePermissions)
    .where(inArray(clubRolePermissions.roleId, roleIds));

  const permsByRole = new Map<string, PermissionKey[]>();
  for (const row of permRows) {
    const list = permsByRole.get(row.roleId) ?? [];
    list.push(row.permissionKey as PermissionKey);
    permsByRole.set(row.roleId, list);
  }

  const resolved = resolveEffectivePermissions(
    assignments.map((a) => ({
      rank: a.rank,
      scopeDomainId: a.scopeDomainId,
      permissions: permsByRole.get(a.roleId) ?? [],
    })),
  );

  return {
    memberId: member.id,
    status: member.status,
    ...resolved,
  };
}

/** Check if user has an active (non-withdrawn) application in `driveId` (COI isolation). */
export async function isActiveDriveApplicant(
  userId: string,
  driveId: string,
): Promise<boolean> {
  const rows = await dbAdmin
    .select({ id: applications.id })
    .from(applications)
    .where(
      and(
        eq(applications.driveId, driveId),
        eq(applications.applicantUserId, userId),
        ne(applications.status, "WITHDRAWN"),
      ),
    )
    .limit(1);

  return rows.length > 0;
}

/** Check if user has an active (non-withdrawn) application in any OPEN/CLOSED drive of `clubId`. */
export async function isActiveClubApplicant(
  userId: string,
  clubId: string,
): Promise<boolean> {
  const rows = await dbAdmin
    .select({ id: applications.id })
    .from(applications)
    .innerJoin(
      recruitmentDrives,
      eq(applications.driveId, recruitmentDrives.id),
    )
    .where(
      and(
        eq(applications.clubId, clubId),
        eq(applications.applicantUserId, userId),
        ne(applications.status, "WITHDRAWN"),
        inArray(recruitmentDrives.status, ["OPEN", "CLOSED"]),
      ),
    )
    .limit(1);

  return rows.length > 0;
}

/**
 * Enforce club membership, required permission (with optional domain scope),
 * and optional active-applicant COI exclusion (`DEC-028`).
 */
export async function assertClubPermission(
  ctx: AuthContext | null,
  clubId: string,
  permission: PermissionKey,
  options?: { domainId?: string | null; driveId?: string | null },
): Promise<MemberClubAccess> {
  if (!ctx) {
    throw new AuthorizationError("Authentication required.");
  }

  if (options?.driveId) {
    const isApplicant = await isActiveDriveApplicant(
      ctx.effectiveUserId,
      options.driveId,
    );
    if (isApplicant) {
      throw new AuthorizationError(
        "Access restricted while you have an active application in this drive.",
      );
    }
  }

  const access = await getUserClubAccess(ctx.effectiveUserId, clubId);
  if (!access) {
    throw new AuthorizationError("Active club membership required.");
  }

  if (!hasEffectivePermission(access, permission, options?.domainId)) {
    throw new AuthorizationError(`Missing required permission: ${permission}`);
  }

  return access;
}
