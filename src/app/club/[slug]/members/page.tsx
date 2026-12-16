import { asc, desc, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import {
  ContributionsPanel,
  type ContributionSummaryRow,
} from "@/components/club/contributions-panel";
import {
  MembersManager,
  type DirectoryMemberRow,
} from "@/components/club/members-manager";
import {
  RoleBuilder,
  type RoleWithPermissionsRow,
} from "@/components/club/role-builder";
import { dbAdmin } from "@/db";
import {
  clubDomains,
  clubMembers,
  clubRolePermissions,
  clubRoles,
  memberContributions,
  memberRoleAssignments,
  profiles,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  type PermissionKey,
} from "@/lib/rbac/constants";
import {
  AuthorizationError,
  assertClubPermission,
  getClubBySlug,
} from "@/lib/rbac/server";

export default async function ClubMembersPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  let access;
  try {
    access = await assertClubPermission(ctx, club.id, "club.directory.view");
  } catch (e) {
    if (e instanceof AuthorizationError) {
      redirect(`/c/${club.slug}`);
    }
    throw e;
  }

  const [roles, domains, memberRows, assignmentRows] = await Promise.all([
    dbAdmin
      .select({
        id: clubRoles.id,
        name: clubRoles.name,
        slug: clubRoles.slug,
        rank: clubRoles.rank,
        isSystem: clubRoles.isSystem,
      })
      .from(clubRoles)
      .where(eq(clubRoles.clubId, club.id))
      .orderBy(asc(clubRoles.rank)),
    dbAdmin
      .select({ id: clubDomains.id, name: clubDomains.name })
      .from(clubDomains)
      .where(eq(clubDomains.clubId, club.id))
      .orderBy(asc(clubDomains.sortOrder)),
    dbAdmin
      .select({
        memberId: clubMembers.id,
        userId: clubMembers.userId,
        status: clubMembers.status,
        joinedAt: clubMembers.joinedAt,
        fullName: profiles.fullName,
        srn: profiles.srn,
        campus: profiles.campus,
        branch: profiles.branch,
        semester: profiles.semester,
      })
      .from(clubMembers)
      .innerJoin(profiles, eq(clubMembers.userId, profiles.id))
      .where(eq(clubMembers.clubId, club.id)),
    dbAdmin
      .select({
        assignmentId: memberRoleAssignments.id,
        memberId: memberRoleAssignments.clubMemberId,
        roleId: clubRoles.id,
        roleName: clubRoles.name,
        roleSlug: clubRoles.slug,
        roleRank: clubRoles.rank,
        domainId: memberRoleAssignments.scopeDomainId,
      })
      .from(memberRoleAssignments)
      .innerJoin(clubRoles, eq(memberRoleAssignments.clubRoleId, clubRoles.id))
      .innerJoin(
        clubMembers,
        eq(memberRoleAssignments.clubMemberId, clubMembers.id),
      )
      .where(eq(clubMembers.clubId, club.id)),
  ]);

  const domainNameMap = new Map(domains.map((d) => [d.id, d.name]));
  const assignmentsByMember = new Map<
    string,
    DirectoryMemberRow["assignments"]
  >();

  for (const a of assignmentRows) {
    const list = assignmentsByMember.get(a.memberId) ?? [];
    list.push({
      assignmentId: a.assignmentId,
      roleId: a.roleId,
      roleName: a.roleName,
      roleSlug: a.roleSlug,
      roleRank: a.roleRank,
      domainName: a.domainId ? (domainNameMap.get(a.domainId) ?? null) : null,
    });
    assignmentsByMember.set(a.memberId, list);
  }

  const directoryRows: DirectoryMemberRow[] = memberRows.map((m) => {
    const assigns = assignmentsByMember.get(m.memberId) ?? [];
    const maxRank = assigns.reduce((acc, cur) => Math.max(acc, cur.roleRank), 0);
    return {
      memberId: m.memberId,
      userId: m.userId,
      fullName: m.fullName,
      srn: m.srn,
      campus: m.campus,
      branch: m.branch,
      semester: m.semester,
      status: m.status,
      joinedAt: m.joinedAt.toISOString(),
      maxRank,
      assignments: assigns,
    };
  });

  const rolePermRows =
    roles.length > 0
      ? await dbAdmin
          .select({
            roleId: clubRolePermissions.roleId,
            permissionKey: clubRolePermissions.permissionKey,
          })
          .from(clubRolePermissions)
          .where(
            inArray(
              clubRolePermissions.roleId,
              roles.map((r) => r.id),
            ),
          )
      : [];

  const permsByRole = new Map<string, PermissionKey[]>();
  for (const row of rolePermRows) {
    const list = permsByRole.get(row.roleId) ?? [];
    list.push(row.permissionKey as PermissionKey);
    permsByRole.set(row.roleId, list);
  }

  const rolesWithPerms: RoleWithPermissionsRow[] = roles
    .slice()
    .reverse()
    .map((r) => ({
      ...r,
      permissions: permsByRole.get(r.id) ?? [],
    }));

  const contribRows = await dbAdmin
    .select()
    .from(memberContributions)
    .where(eq(memberContributions.clubId, club.id))
    .orderBy(desc(memberContributions.createdAt));

  const memberInfoByUserId = new Map(
    memberRows.map((m) => [
      m.userId,
      { fullName: m.fullName, srn: m.srn },
    ]),
  );
  const contribMap = new Map<string, ContributionSummaryRow>();
  for (const c of contribRows) {
    const info = memberInfoByUserId.get(c.userId);
    if (!info) continue;
    const existing = contribMap.get(c.userId) ?? {
      userId: c.userId,
      fullName: info.fullName,
      srn: info.srn,
      totalPoints: 0,
      recentNotes: [],
    };
    existing.totalPoints += c.points;
    if (existing.recentNotes.length < 3) existing.recentNotes.push(c.note);
    contribMap.set(c.userId, existing);
  }
  const contributions = Array.from(contribMap.values()).sort(
    (a, b) => b.totalPoints - a.totalPoints,
  );

  const canManageRoles = hasEffectivePermission(access, "club.roles.manage");
  const canRecordContrib =
    hasEffectivePermission(access, "event.manage") ||
    hasEffectivePermission(access, "club.members.manage");

  return (
    <div className="space-y-8">
      <MembersManager
        clubId={club.id}
        actorMaxRank={access.maxRank}
        actorUserId={ctx.effectiveUserId}
        isImpersonating={ctx.isImpersonating}
        canManageMembers={hasEffectivePermission(access, "club.members.manage")}
        canManageRoles={canManageRoles}
        canTransferOwnership={hasEffectivePermission(
          access,
          "club.ownership.transfer",
        )}
        roles={roles.slice().reverse()}
        domains={domains}
        members={directoryRows}
      />

      <ContributionsPanel
        clubId={club.id}
        clubSlug={club.slug}
        canRecord={canRecordContrib}
        members={memberRows
          .filter((m) => m.status === "ACTIVE")
          .map((m) => ({
            userId: m.userId,
            fullName: m.fullName,
            srn: m.srn,
          }))}
        contributions={contributions}
      />

      {canManageRoles && (
        <RoleBuilder
          clubId={club.id}
          clubSlug={club.slug}
          actorMaxRank={access.maxRank}
          actorClubWidePermissions={Array.from(access.clubWidePermissions)}
          roles={rolesWithPerms}
        />
      )}
    </div>
  );
}
