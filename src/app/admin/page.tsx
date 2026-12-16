import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/admin/admin-console";
import { dbAdmin } from "@/db";
import {
  auditLogs,
  clubMembers,
  clubRoles,
  clubs,
  memberRoleAssignments,
  profiles,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { isDrivePurgeEligible } from "@/lib/privacy/dpdp";

async function loadArchivedDrivesSummary(clubNameMap: Map<string, string>) {
  const archived = await dbAdmin
    .select()
    .from(recruitmentDrives)
    .where(eq(recruitmentDrives.status, "ARCHIVED"))
    .orderBy(desc(recruitmentDrives.archivedAt))
    .limit(100);
  const now = new Date();
  return archived.map((d) => ({
    id: d.id,
    title: d.title,
    clubName: clubNameMap.get(d.clubId) ?? "Club",
    archivedAtIso: d.archivedAt ? d.archivedAt.toISOString() : null,
    dpdpPurgeDueAtIso: d.dpdpPurgeDueAt ? d.dpdpPurgeDueAt.toISOString() : null,
    purgeReady: isDrivePurgeEligible(d, now),
  }));
}

export default async function AdminPage() {
  const ctx = await getAuthContext();
  if (!ctx || !ctx.isSuperAdminEffective) {
    redirect("/dashboard");
  }

  const [clubRows, userRows, memberRows, logRows] = await Promise.all([
    dbAdmin.select().from(clubs).orderBy(desc(clubs.createdAt)),
    dbAdmin.select().from(profiles).orderBy(desc(profiles.createdAt)).limit(200),
    dbAdmin
      .select({
        clubId: clubMembers.clubId,
        status: clubMembers.status,
        fullName: profiles.fullName,
        roleRank: clubRoles.rank,
      })
      .from(clubMembers)
      .innerJoin(profiles, eq(clubMembers.userId, profiles.id))
      .leftJoin(
        memberRoleAssignments,
        eq(memberRoleAssignments.clubMemberId, clubMembers.id),
      )
      .leftJoin(clubRoles, eq(memberRoleAssignments.clubRoleId, clubRoles.id)),
    dbAdmin
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(100),
  ]);

  const userNameMap = new Map(userRows.map((u) => [u.id, u.fullName]));
  const clubNameMap = new Map(clubRows.map((c) => [c.id, c.name]));

  const clubSummaries = clubRows.map((c) => {
    const activeMembers = new Set<string>();
    const coHeads = new Set<string>();
    for (const m of memberRows) {
      if (m.clubId === c.id && m.status === "ACTIVE") {
        activeMembers.add(m.fullName);
        if (m.roleRank === 100) coHeads.add(m.fullName);
      }
    }
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      campus: c.campus,
      category: c.category,
      status: c.status,
      memberCount: activeMembers.size,
      coHeads: Array.from(coHeads),
    };
  });

  const formattedUsers = userRows.map((u) => ({
    id: u.id,
    srn: u.srn,
    fullName: u.fullName,
    email: u.email,
    campus: u.campus,
    branch: u.branch,
    semester: u.semester,
    isSuperAdmin: u.isSuperAdmin,
    isBanned: u.isBanned,
    anonymizedAt: u.anonymizedAt ? u.anonymizedAt.toISOString() : null,
  }));

  const formattedLogs = logRows.map((l) => ({
    id: l.id,
    action: l.action,
    targetType: l.targetType,
    clubName: l.clubId ? (clubNameMap.get(l.clubId) ?? null) : null,
    actorName: userNameMap.get(l.actorUserId) ?? l.actorUserId,
    impersonatedName: l.impersonatedUserId
      ? (userNameMap.get(l.impersonatedUserId) ?? l.impersonatedUserId)
      : null,
    diffJson: l.diffJson,
    createdAt: l.createdAt.toISOString(),
  }));

  const archivedDrives = await loadArchivedDrivesSummary(clubNameMap);

  return (
    <AdminConsole
      clubs={clubSummaries}
      users={formattedUsers}
      auditLogs={formattedLogs}
      archivedDrives={archivedDrives}
    />
  );
}
