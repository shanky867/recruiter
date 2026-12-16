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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          PES University Club Directory
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Discover official clubs across RR &amp; EC campuses and view open
          recruitment drives.
        </p>
      </div>

      <form
        method="GET"
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-5"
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
          className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="ALL">All Campuses</option>
          <option value="RR">RR Campus</option>
          <option value="EC">EC Campus</option>
        </select>
        <select
          name="category"
          defaultValue={category || "ALL"}
          className="flex h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="ALL">All Categories</option>
          {CLUB_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium">
            <input
              type="checkbox"
              name="recruiting"
              value="1"
              defaultChecked={recruitingOnly}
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
          <CardContent className="py-10 text-center text-sm text-slate-500">
            No matching active clubs found.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {clubRows.map((club) => {
            const openCount = openDriveCounts.get(club.id) ?? 0;
            const fg = getAccessibleTextColor(club.accentColor);
            return (
              <Card key={club.id} className="flex flex-col overflow-hidden">
                <div
                  className="h-2 w-full"
                  style={{ backgroundColor: club.accentColor }}
                />
                <CardHeader className="flex-row items-center gap-3 space-y-0">
                  {club.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={club.logoUrl}
                      alt={club.name}
                      className="h-11 w-11 rounded-lg object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-bold"
                      style={{ backgroundColor: club.accentColor, color: fg }}
                    >
                      {club.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">
                      {club.name}
                    </CardTitle>
                    <CardDescription className="flex items-center gap-1.5 pt-1">
                      <Badge variant="outline" className="text-[10px]">
                        {club.campus}
                      </Badge>
                      <span>{club.category}</span>
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  <p className="line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
                    {club.tagline ?? club.description ?? "Official PESU club."}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    {openCount > 0 ? (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{ backgroundColor: club.accentColor, color: fg }}
                      >
                        Recruiting ({openCount})
                      </span>
                    ) : (
                      <Badge variant="secondary">No open drives</Badge>
                    )}
                    <Link href={`/c/${club.slug}`}>
                      <Button size="sm" variant="outline">
                        View Club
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
