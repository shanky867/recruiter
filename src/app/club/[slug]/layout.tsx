import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/context";
import {
  hasEffectivePermission,
  hasPermissionAnywhere,
} from "@/lib/rbac/constants";
import { getClubBySlug, getUserClubAccess } from "@/lib/rbac/server";
import { getAccessibleTextColor } from "@/lib/utils/contrast";
import { Badge } from "@/components/ui/badge";

export default async function ClubWorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login");
  }

  const club = await getClubBySlug(slug);
  if (!club) {
    notFound();
  }

  const access = await getUserClubAccess(ctx.effectiveUserId, club.id);
  if (!access) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center dark:border-red-900 dark:bg-red-950/40">
        <h1 className="text-lg font-semibold text-red-800 dark:text-red-200">
          403 — Club Access Restricted
        </h1>
        <p className="mt-2 text-sm text-red-700 dark:text-red-300">
          You must be an active member of {club.name} to enter its workspace.
        </p>
        <Link
          href={`/c/${club.slug}`}
          className="mt-4 inline-block text-sm font-medium text-blue-600 hover:underline"
        >
          View public club page
        </Link>
      </div>
    );
  }

  const canEditSettings = hasEffectivePermission(access, "club.settings.edit");
  const canManageDrives =
    hasPermissionAnywhere(access, "drive.manage") ||
    hasPermissionAnywhere(access, "applicant.view") ||
    hasPermissionAnywhere(access, "decision.finalize");
  const canViewBank = hasPermissionAnywhere(access, "question_bank.manage");
  const canEvaluate =
    hasPermissionAnywhere(access, "interview.evaluate") ||
    hasPermissionAnywhere(access, "interview.schedule.all") ||
    hasPermissionAnywhere(access, "decision.finalize");
  const canViewFinance =
    hasPermissionAnywhere(access, "finance.view") ||
    hasPermissionAnywhere(access, "finance.manage") ||
    hasPermissionAnywhere(access, "finance.approve");
  const canViewAudit = hasEffectivePermission(access, "audit.view");

  const accentFg = getAccessibleTextColor(club.accentColor);

  const navItems = [
    { href: `/club/${club.slug}/overview`, label: "Overview", show: true },
    {
      href: `/club/${club.slug}/wizard`,
      label: club.wizardCompletedAt ? "Club Settings" : "5-Step Setup Wizard",
      show: canEditSettings,
    },
    { href: `/club/${club.slug}/members`, label: "Members & Roles", show: true },
    {
      href: `/club/${club.slug}/drives`,
      label: "Recruitment Drives",
      show: canManageDrives,
    },
    {
      href: `/club/${club.slug}/question-bank`,
      label: "Question Bank",
      show: canViewBank,
    },
    {
      href: `/club/${club.slug}/interviews`,
      label: "My Interviews",
      show: canEvaluate,
    },
    {
      href: `/club/${club.slug}/events`,
      label: "Events & Calendar",
      show: true,
    },
    {
      href: `/club/${club.slug}/finance`,
      label: "Finance Ledger",
      show: canViewFinance,
    },
    { href: `/club/${club.slug}/audit`, label: "Audit Log", show: canViewAudit },
  ].filter((item) => item.show);

  return (
    <div
      className="grid gap-6 lg:grid-cols-[240px_1fr]"
      style={
        {
          "--club-accent": club.accentColor,
          "--club-accent-fg": accentFg,
        } as React.CSSProperties
      }
    >
      <aside className="space-y-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold"
              style={{ backgroundColor: club.accentColor, color: accentFg }}
            >
              {club.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-[var(--fg)]">
                {club.name}
              </p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                  {club.campus}
                </Badge>
                <span className="text-[11px] text-[var(--fg-muted)]">
                  Rank {access.maxRank}
                </span>
              </div>
            </div>
          </div>

          <nav className="mt-4 flex flex-col gap-0.5">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href={`/c/${club.slug}`}
              className="mt-2 border-t border-[var(--border)] px-2.5 pt-2.5 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:text-[var(--fg)]"
            >
              Public page ↗
            </Link>
          </nav>
        </div>
      </aside>

      <section className="min-w-0">{children}</section>
    </div>
  );
}
