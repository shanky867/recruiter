import { asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { ClubWizard } from "@/components/club/club-wizard";
import { dbAdmin } from "@/db";
import { clubDomains } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  AuthorizationError,
  assertClubPermission,
  getClubBySlug,
} from "@/lib/rbac/server";

export default async function ClubWizardPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const club = await getClubBySlug(slug);
  if (!club) notFound();

  try {
    await assertClubPermission(ctx, club.id, "club.settings.edit");
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          403 — Only Co-Heads and Vice-Heads can edit club setup &amp; branding.
        </div>
      );
    }
    throw e;
  }

  const domains = await dbAdmin
    .select({
      id: clubDomains.id,
      name: clubDomains.name,
      description: clubDomains.description,
    })
    .from(clubDomains)
    .where(eq(clubDomains.clubId, club.id))
    .orderBy(asc(clubDomains.sortOrder));

  return (
    <ClubWizard
      club={{
        id: club.id,
        slug: club.slug,
        name: club.name,
        category: club.category,
        campus: club.campus,
        tagline: club.tagline ?? "",
        description: club.description ?? "",
        vision: club.vision ?? "",
        logoUrl: club.logoUrl ?? "",
        bannerUrl: club.bannerUrl ?? "",
        accentColor: club.accentColor,
        customThemeCss: club.customThemeCss ?? "",
        socialLinks: club.socialLinksJson ?? {},
      }}
      existingDomains={domains}
    />
  );
}
