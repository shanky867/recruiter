import { and, asc, eq, ilike, or } from "drizzle-orm";
import Link from "next/link";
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
import { withAnonContext } from "@/db";
import { clubs, recruitmentDrives } from "@/db/schema";
import { CLUB_CATEGORIES } from "@/lib/security/club-validators";
import { getAccessibleTextColor } from "@/lib/utils/contrast";

export const dynamic = "force-dynamic";

export default async function PublicClubsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    campus?: string;
    category?: string;
    recruiting?: string;
  }>;
}) {
  const sp = await searchParams;
  const query = sp.q?.trim() ?? "";
  const campus = sp.campus?.trim() ?? "";
  const category = sp.category?.trim() ?? "";
  const recruitingOnly = sp.recruiting === "1";

  let clubRows: Array<typeof clubs.$inferSelect> = [];
  let openDriveCounts = new Map<string, number>();

  if (process.env.DATABASE_POOL_URL || process.env.DATABASE_DIRECT_URL) {
    const result = await withAnonContext(async (tx) => {
      const filters = [eq(clubs.status, "ACTIVE")];
      if (campus && campus !== "ALL") {
        filters.push(
          or(eq(clubs.campus, campus), eq(clubs.campus, "BOTH"))!,
        );
      }
      if (category && category !== "ALL") {
        filters.push(eq(clubs.category, category));
      }
      if (query) {
        filters.push(
          or(
            ilike(clubs.name, `%${query}%`),
            ilike(clubs.tagline, `%${query}%`),
          )!,
        );
      }

      const [matchedClubs, openDrives] = await Promise.all([
        tx
          .select()
          .from(clubs)
          .where(and(...filters))
          .orderBy(asc(clubs.name)),
        tx
          .select({ clubId: recruitmentDrives.clubId })
          .from(recruitmentDrives)
          .where(eq(recruitmentDrives.status, "OPEN")),
      ]);

      return { matchedClubs, openDrives };
    });

    openDriveCounts = new Map<string, number>();
    for (const d of result.openDrives) {
      openDriveCounts.set(d.clubId, (openDriveCounts.get(d.clubId) ?? 0) + 1);
    }
    clubRows = recruitingOnly
      ? result.matchedClubs.filter((c) => (openDriveCounts.get(c.id) ?? 0) > 0)
      : result.matchedClubs;
  }

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--fg)]">
          Clubs
        </h1>
        <p className="text-sm text-[var(--fg-muted)]">
          Official student clubs across RR &amp; EC campuses.
        </p>
      </div>

      <form
        method="GET"
        className="grid gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:grid-cols-5"
      >
        <Input
          name="q"
          defaultValue={query}
          placeholder="Search clubs..."
          className="sm:col-span-2"
        />
        <select
          name="campus"
          defaultValue={campus || "ALL"}
          className="flex h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm text-[var(--fg)]"
        >
          <option value="ALL">All campuses</option>
          <option value="RR">RR Campus</option>
          <option value="EC">EC Campus</option>
        </select>
        <select
          name="category"
          defaultValue={category || "ALL"}
          className="flex h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-sm text-[var(--fg)]"
        >
          <option value="ALL">All categories</option>
          {CLUB_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2 px-1">
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--fg-muted)]">
            <input
              type="checkbox"
              name="recruiting"
              value="1"
              defaultChecked={recruitingOnly}
              className="rounded accent-[var(--accent)]"
            />
            Recruiting
          </label>
          <Button type="submit" size="sm" className="ml-auto">
            Filter
          </Button>
        </div>
      </form>

      {clubRows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[var(--fg-muted)]">
            No matching clubs found.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {clubRows.map((club) => {
            const openCount = openDriveCounts.get(club.id) ?? 0;
            const fg = getAccessibleTextColor(club.accentColor);
            return (
              <Card
                key={club.id}
                className="flex flex-col hover:border-[var(--border-strong)]"
              >
                <CardHeader className="flex-row items-center gap-3.5 space-y-0 pb-4">
                  {club.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={club.logoUrl}
                      alt={club.name}
                      className="h-10 w-10 rounded-lg object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-semibold"
                      style={{ backgroundColor: club.accentColor, color: fg }}
                    >
                      {club.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <CardTitle className="truncate text-[15px]">
                      {club.name}
                    </CardTitle>
                    <CardDescription className="flex items-center gap-1.5 pt-0.5 text-xs">
                      <span>{club.campus}</span>
                      <span>·</span>
                      <span>{club.category}</span>
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-5">
                  <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--fg-muted)]">
                    {club.tagline ?? club.description ?? "Official PESU club."}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    {openCount > 0 ? (
                      <Badge variant="success">Recruiting ({openCount})</Badge>
                    ) : (
                      <Badge variant="secondary">Closed</Badge>
                    )}
                    <Link href={`/c/${club.slug}`}>
                      <Button size="sm" variant="outline">
                        View →
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
