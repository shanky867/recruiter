import { desc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { DrivesList } from "@/components/drives/drives-list";
import { dbAdmin } from "@/db";
import { applications, drivePositions, recruitmentDrives } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { hasPermissionAnywhere } from "@/lib/rbac/constants";
import { getClubBySlug, getUserClubAccess } from "@/lib/rbac/server";

export default async function ClubDrivesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  const access = await getUserClubAccess(ctx.effectiveUserId, club.id);
  const canManageDrives = access
    ? hasPermissionAnywhere(access, "drive.manage")
    : false;
  const canViewApplicants = access
    ? hasPermissionAnywhere(access, "applicant.view") ||
      hasPermissionAnywhere(access, "decision.finalize")
    : false;

  if (!access || (!canManageDrives && !canViewApplicants)) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
        403 — You need <code>drive.manage</code>, <code>applicant.view</code>,
        or <code>decision.finalize</code> permission to access recruitment
        drives.
      </div>
    );
  }

  const [driveRows, posRows, appRows] = await Promise.all([
    dbAdmin
      .select()
      .from(recruitmentDrives)
      .where(eq(recruitmentDrives.clubId, club.id))
      .orderBy(desc(recruitmentDrives.createdAt)),
    dbAdmin
      .select({ driveId: drivePositions.driveId })
      .from(drivePositions)
      .where(eq(drivePositions.clubId, club.id)),
    dbAdmin
      .select({ driveId: applications.driveId })
      .from(applications)
      .where(eq(applications.clubId, club.id)),
  ]);

  const posCounts = new Map<string, number>();
  for (const p of posRows) {
    posCounts.set(p.driveId, (posCounts.get(p.driveId) ?? 0) + 1);
  }
  const appCounts = new Map<string, number>();
  for (const a of appRows) {
    appCounts.set(a.driveId, (appCounts.get(a.driveId) ?? 0) + 1);
  }

  return (
    <DrivesList
      clubId={club.id}
      clubSlug={club.slug}
      canManageDrives={canManageDrives}
      canViewApplicants={canViewApplicants}
      drives={driveRows.map((d) => ({
        id: d.id,
        title: d.title,
        slug: d.slug,
        status: d.status,
        closesAt: d.closesAt ? d.closesAt.toISOString() : null,
        positionCount: posCounts.get(d.id) ?? 0,
        applicationCount: appCounts.get(d.id) ?? 0,
      }))}
    />
  );
}
