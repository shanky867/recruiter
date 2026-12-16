import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AnnouncementsPanel } from "@/components/club/announcements-panel";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { dbAdmin } from "@/db";
import {
  clubAnnouncements,
  clubDomains,
  clubMembers,
  profiles,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import { getClubBySlug, getUserClubAccess } from "@/lib/rbac/server";

export default async function ClubOverviewPage({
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
  if (!access) redirect(`/c/${club.slug}`);

  const canManageSettings = hasEffectivePermission(access, "club.settings.edit");
  const canManageAnnouncements = hasEffectivePermission(
    access,
    "club.announcements.manage",
  );

  const [domains, activeMembers, annRows] = await Promise.all([
    dbAdmin
      .select({ id: clubDomains.id, name: clubDomains.name })
      .from(clubDomains)
      .where(eq(clubDomains.clubId, club.id)),
    dbAdmin
      .select({ id: clubMembers.id })
      .from(clubMembers)
      .where(
        and(eq(clubMembers.clubId, club.id), eq(clubMembers.status, "ACTIVE")),
      ),
    dbAdmin
      .select({
        id: clubAnnouncements.id,
        title: clubAnnouncements.title,
        body: clubAnnouncements.body,
        visibility: clubAnnouncements.visibility,
        domainId: clubAnnouncements.domainId,
        authorName: profiles.fullName,
        createdAt: clubAnnouncements.createdAt,
      })
      .from(clubAnnouncements)
      .leftJoin(profiles, eq(clubAnnouncements.createdBy, profiles.id))
      .where(eq(clubAnnouncements.clubId, club.id))
      .orderBy(desc(clubAnnouncements.createdAt))
      .limit(30),
  ]);

  const domainMap = new Map(domains.map((d) => [d.id, d.name]));

  return (
    <div className="space-y-6">
      {!club.wizardCompletedAt && canManageSettings && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
          <div>
            <strong>Finish your 5-Step Club Setup:</strong> Add your club story,
            compressed logo/banner, domains, and brand theme color.
          </div>
          <Link href={`/club/${club.slug}/wizard`}>
            <Button size="sm">Resume 5-Step Wizard</Button>
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Members</CardDescription>
            <CardTitle className="text-2xl">{activeMembers.length}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Across {domains.length} domain(s)
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Campus</CardDescription>
            <CardTitle className="text-2xl">{club.campus}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Category: {club.category}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Your Effective Rank</CardDescription>
            <CardTitle className="text-2xl">{access.maxRank}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500">
            Status: {club.status}
          </CardContent>
        </Card>
      </div>

      <AnnouncementsPanel
        clubId={club.id}
        canManage={canManageAnnouncements}
        domains={domains}
        announcements={annRows.map((a) => ({
          id: a.id,
          title: a.title,
          body: a.body,
          visibility: a.visibility,
          domainName: a.domainId ? (domainMap.get(a.domainId) ?? null) : null,
          authorName: a.authorName ?? "Club Lead",
          createdAt: a.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
