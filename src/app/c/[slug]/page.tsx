import { and, asc, desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { withAnonContext } from "@/db";
import {
  clubAnnouncements,
  clubDomains,
  clubs,
  events,
  recruitmentDrives,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { getUserClubAccess } from "@/lib/rbac/server";
import { parseAndSanitizeClubThemeCss } from "@/lib/security/club-theme";
import { getAccessibleTextColor } from "@/lib/utils/contrast";

export const dynamic = "force-dynamic";

export default async function PublicClubPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const data = await withAnonContext(async (tx) => {
    const [club] = await tx
      .select()
      .from(clubs)
      .where(and(eq(clubs.slug, slug), eq(clubs.status, "ACTIVE")))
      .limit(1);

    if (!club) return null;

    const [domains, announcements, drives, publicEvents] = await Promise.all([
      tx
        .select()
        .from(clubDomains)
        .where(and(eq(clubDomains.clubId, club.id), eq(clubDomains.isActive, true)))
        .orderBy(asc(clubDomains.sortOrder)),
      tx
        .select()
        .from(clubAnnouncements)
        .where(
          and(
            eq(clubAnnouncements.clubId, club.id),
            eq(clubAnnouncements.visibility, "PUBLIC"),
          ),
        )
        .orderBy(desc(clubAnnouncements.createdAt))
        .limit(10),
      tx
        .select()
        .from(recruitmentDrives)
        .where(
          and(
            eq(recruitmentDrives.clubId, club.id),
            eq(recruitmentDrives.status, "OPEN"),
          ),
        )
        .orderBy(desc(recruitmentDrives.createdAt)),
      tx
        .select()
        .from(events)
        .where(
          and(
            eq(events.clubId, club.id),
            eq(events.visibility, "PUBLIC"),
            inArray(events.status, ["PUBLISHED", "COMPLETED"]),
          ),
        )
        .orderBy(asc(events.startsAt))
        .limit(10),
    ]);

    return { club, domains, announcements, drives, publicEvents };
  });

  if (!data) notFound();

  const { club, domains, announcements, drives, publicEvents } = data;
  const ctx = await getAuthContext();
  const memberAccess = ctx
    ? await getUserClubAccess(ctx.effectiveUserId, club.id)
    : null;
  const accentFg = getAccessibleTextColor(club.accentColor);
  const socials = Object.entries(club.socialLinksJson ?? {}).filter(
    ([, url]) => Boolean(url),
  );
  const sanitizedTheme = parseAndSanitizeClubThemeCss(club.customThemeCss ?? "");
  const themeStyle = sanitizedTheme.ok ? sanitizedTheme.sanitizedCss : "";

  return (
    <div
      className="club-theme-scope space-y-6 rounded-2xl p-1 sm:p-2"
      style={
        {
          "--club-accent": club.accentColor,
          "--club-accent-fg": accentFg,
          backgroundColor: "var(--club-bg, transparent)",
          color: "var(--club-fg, var(--fg))",
          fontFamily: "var(--club-font, inherit)",
        } as React.CSSProperties
      }
    >
      {themeStyle && <style>{themeStyle}</style>}
      <div
        className="overflow-hidden border"
        style={{
          borderRadius: "var(--club-banner-radius, 16px)",
          borderColor: "var(--club-border, var(--border))",
          backgroundColor: "var(--club-surface, var(--surface))",
          boxShadow: "var(--club-card-shadow, none)",
        }}
      >
        <div
          className="relative w-full bg-cover bg-center"
          style={{
            height: "var(--club-banner-height, 180px)",
            ...(club.bannerUrl
              ? { backgroundImage: `url(${club.bannerUrl})` }
              : { backgroundColor: `var(--club-accent, ${club.accentColor})` }),
          }}
        >
          <div
            className="absolute inset-0"
            style={{ background: "var(--club-banner-overlay, transparent)" }}
          />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4 p-6">
          <div className="flex items-center gap-4">
            {club.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={club.logoUrl}
                alt={club.name}
                className="relative -mt-12 h-20 w-20 border-4 object-cover shadow-sm"
                style={{
                  borderRadius: "var(--club-radius, 14px)",
                  borderColor: "var(--club-surface, var(--surface))",
                  backgroundColor: "var(--club-surface, var(--surface))",
                }}
              />
            ) : (
              <div
                className="relative -mt-12 flex h-20 w-20 items-center justify-center border-4 text-xl font-bold shadow-sm"
                style={{
                  borderRadius: "var(--club-radius, 14px)",
                  borderColor: "var(--club-surface, var(--surface))",
                  backgroundColor: `var(--club-accent, ${club.accentColor})`,
                  color: `var(--club-accent-fg, ${accentFg})`,
                }}
              >
                {club.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className="text-2xl font-bold"
                  style={{
                    fontFamily: "var(--club-heading-font, inherit)",
                    letterSpacing: "var(--club-heading-tracking, -0.025em)",
                    color: "var(--club-fg, var(--fg))",
                  }}
                >
                  {club.name}
                </h1>
                <Badge variant="outline">{club.campus} Campus</Badge>
                <Badge variant="secondary">{club.category}</Badge>
              </div>
              {club.tagline && (
                <p
                  className="mt-1 text-sm"
                  style={{ color: "var(--club-fg-muted, var(--fg-muted))" }}
                >
                  {club.tagline}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {socials.map(([label, url]) => (
              <a
                key={label}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="border px-3 py-1.5 text-xs font-medium capitalize transition-opacity hover:opacity-80"
                style={{
                  borderRadius: "var(--club-radius, 8px)",
                  borderColor: "var(--club-border, var(--border))",
                  color: "var(--club-fg, var(--fg))",
                }}
              >
                {label} ↗
              </a>
            ))}
            {memberAccess && (
              <Link href={`/club/${club.slug}/overview`}>
                <Button
                  size="sm"
                  style={{
                    borderRadius: "var(--club-radius, 8px)",
                    backgroundColor: `var(--club-accent, ${club.accentColor})`,
                    color: `var(--club-accent-fg, ${accentFg})`,
                  }}
                >
                  Open Club Workspace
                </Button>
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>About &amp; Vision</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
              <p className="whitespace-pre-wrap">
                {club.description ?? "Club description coming soon."}
              </p>
              {club.vision && (
                <div className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800">
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    Vision
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{club.vision}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Public Announcements</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {announcements.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No public announcements posted yet.
                </p>
              ) : (
                announcements.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <p className="font-semibold">{a.title}</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-400">
                      {a.body}
                    </p>
                    <p className="mt-2 text-xs text-slate-500">
                      {a.createdAt.toLocaleDateString()}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Domains / Departments</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {domains.map((d) => (
                <Badge key={d.id} variant="secondary">
                  {d.name}
                </Badge>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Open Recruitment Drives</CardTitle>
              <CardDescription>
                Active drives accepting PESU student applications.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {drives.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No open drives right now. Check back soon!
                </p>
              ) : (
                drives.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <p className="font-medium">{d.title}</p>
                    {d.closesAt && (
                      <p className="text-xs text-slate-500">
                        Closes {d.closesAt.toLocaleDateString()}
                      </p>
                    )}
                    <Link
                      href={`/c/${club.slug}/drives/${d.slug}`}
                      className="mt-2 inline-block"
                    >
                      <Button
                        size="sm"
                        style={{
                          backgroundColor: club.accentColor,
                          color: accentFg,
                        }}
                      >
                        View &amp; Apply
                      </Button>
                    </Link>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Public Events</CardTitle>
              <CardDescription>
                Workshops, hackathons, and sessions hosted by {club.name}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {publicEvents.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No upcoming public events listed.
                </p>
              ) : (
                publicEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                  >
                    <p className="font-medium">{ev.title}</p>
                    <p className="text-xs text-slate-500">
                      {ev.startsAt.toLocaleDateString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        dateStyle: "medium",
                      })}{" "}
                      · {ev.eventType} · {ev.status}
                    </p>
                    <Link
                      href={`/c/${club.slug}/events/${ev.slug}`}
                      className="mt-2 inline-block"
                    >
                      <Button size="sm" variant="outline">
                        View &amp; Register
                      </Button>
                    </Link>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
