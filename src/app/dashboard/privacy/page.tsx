import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import { applications, clubMembers } from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { PrivacyHub } from "@/components/dashboard/privacy-hub";

export default async function DashboardPrivacyPage() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");

  const [[appCountRow], [memberCountRow]] = await Promise.all([
    dbAdmin
      .select({ total: count() })
      .from(applications)
      .where(eq(applications.applicantUserId, ctx.effectiveUserId)),
    dbAdmin
      .select({ total: count() })
      .from(clubMembers)
      .where(eq(clubMembers.userId, ctx.effectiveUserId)),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          &larr; Back to Dashboard
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          India DPDP Privacy Hub
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Review your recorded consent, download a portable JSON copy of your
          personal data, or permanently anonymize your account.
        </p>
      </div>

      <PrivacyHub
        fullName={ctx.profile.fullName}
        srn={ctx.profile.srn}
        email={ctx.profile.email}
        dpdpConsentAtIso={ctx.profile.dpdpConsentAt.toISOString()}
        applicationCount={Number(appCountRow?.total ?? 0)}
        membershipCount={Number(memberCountRow?.total ?? 0)}
        isImpersonating={ctx.isImpersonating}
      />
    </div>
  );
}
