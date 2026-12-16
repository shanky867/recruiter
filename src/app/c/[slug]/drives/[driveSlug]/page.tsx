import { and, asc, eq } from "drizzle-orm";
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
  clubDomains,
  clubs,
  drivePositions,
  recruitmentDrives,
} from "@/db/schema";
import { getAccessibleTextColor } from "@/lib/utils/contrast";

export const dynamic = "force-dynamic";

export default async function PublicDrivePage({
  params,
}: {
  params: Promise<{ slug: string; driveSlug: string }>;
}) {
  const { slug, driveSlug } = await params;

  const data = await withAnonContext(async (tx) => {
    const [club] = await tx
      .select()
      .from(clubs)
      .where(and(eq(clubs.slug, slug), eq(clubs.status, "ACTIVE")))
      .limit(1);

    if (!club) return null;

    const [drive] = await tx
      .select()
      .from(recruitmentDrives)
      .where(
        and(
          eq(recruitmentDrives.clubId, club.id),
          eq(recruitmentDrives.slug, driveSlug),
        ),
      )
      .limit(1);

    if (!drive) return null;

    const [positions, domains] = await Promise.all([
      tx
        .select()
        .from(drivePositions)
        .where(eq(drivePositions.driveId, drive.id))
        .orderBy(asc(drivePositions.sortOrder)),
      tx
        .select({ id: clubDomains.id, name: clubDomains.name })
        .from(clubDomains)
        .where(eq(clubDomains.clubId, club.id)),
    ]);

    return { club, drive, positions, domains };
  });

  if (!data) notFound();

  const { club, drive, positions, domains } = data;
  const domainMap = new Map(domains.map((d) => [d.id, d.name]));
  const accentFg = getAccessibleTextColor(club.accentColor);
  const isOpen =
    drive.status === "OPEN" &&
    (!drive.closesAt || drive.closesAt > new Date());

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <Link
              href={`/c/${club.slug}`}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              ← {club.name} ({club.campus})
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">{drive.title}</h1>
              <Badge variant={isOpen ? "success" : "secondary"}>
                {isOpen ? "OPEN" : drive.status}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              Max {drive.maxRolesPerApplicant} role(s) per applicant
              {drive.closesAt
                ? ` · Deadline: ${drive.closesAt.toLocaleString()}`
                : ""}
            </p>
          </div>

          <Link href={`/c/${club.slug}/drives/${drive.slug}/apply`}>
            <Button
              size="lg"
              style={{ backgroundColor: club.accentColor, color: accentFg }}
            >
              {isOpen ? "Apply Now →" : "View Application"}
            </Button>
          </Link>
        </div>

        {drive.description && (
          <p className="mt-4 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">
            {drive.description}
          </p>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {positions.map((pos) => (
          <Card key={pos.id}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">{pos.title}</CardTitle>
                <Badge variant="outline">{pos.seats} seats</Badge>
              </div>
              <CardDescription>
                Domain: {domainMap.get(pos.domainId) ?? "General"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
              {pos.description && <p>{pos.description}</p>}
              <p className="font-medium text-slate-800 dark:text-slate-200">
                Eligibility:{" "}
                {pos.openToAll
                  ? "Open to all PESU students"
                  : [
                      pos.allowedCampuses.length
                        ? `Campus: ${pos.allowedCampuses.join("/")}`
                        : null,
                      pos.allowedSemesters.length
                        ? `Sem: ${pos.allowedSemesters.join(", ")}`
                        : null,
                      pos.allowedBranches.length
                        ? `Branch: ${pos.allowedBranches.join(", ")}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Open"}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
