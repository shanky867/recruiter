import { asc, desc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { dbAdmin } from "@/db";
import {
  clubFinanceSettings,
  events,
  financeLedgerEntries,
  profiles,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  computeClubFinanceSummary,
  type LedgerEntryStatus,
  type LedgerEntryType,
} from "@/lib/phase2/finance";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import { getClubBySlug, getUserClubAccess } from "@/lib/rbac/server";
import { Card } from "@/components/ui/card";
import { FinanceLedger } from "@/components/finance/finance-ledger";

async function loadFinancePageData(clubId: string) {
  const [settingsRows, eventRows, entryRows, userRows] = await Promise.all([
    dbAdmin
      .select()
      .from(clubFinanceSettings)
      .where(eq(clubFinanceSettings.clubId, clubId))
      .limit(1),
    dbAdmin
      .select({
        id: events.id,
        title: events.title,
        budgetAllocatedPaise: events.budgetAllocatedPaise,
      })
      .from(events)
      .where(eq(events.clubId, clubId))
      .orderBy(asc(events.startsAt)),
    dbAdmin
      .select()
      .from(financeLedgerEntries)
      .where(eq(financeLedgerEntries.clubId, clubId))
      .orderBy(desc(financeLedgerEntries.entryDate)),
    dbAdmin
      .select({ id: profiles.id, fullName: profiles.fullName })
      .from(profiles),
  ]);

  const settings = settingsRows[0];
  const thresholdPaise = settings?.approvalThresholdPaise ?? 500000;
  const openingPaise = settings?.openingBalancePaise ?? 0;

  const summary = computeClubFinanceSummary(
    entryRows.map((e) => ({
      id: e.id,
      eventId: e.eventId,
      entryType: e.entryType as LedgerEntryType,
      category: e.category,
      amountPaise: e.amountPaise,
      entryDate: e.entryDate,
      status: e.status as LedgerEntryStatus,
    })),
    eventRows,
    openingPaise,
  );

  const defaultDateInput = new Date().toISOString().slice(0, 10);
  return {
    thresholdPaise,
    openingPaise,
    eventRows,
    entryRows,
    userRows,
    summary,
    defaultDateInput,
  };
}

export default async function ClubFinancePage({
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
  const canView =
    access &&
    (hasEffectivePermission(access, "finance.view") ||
      hasEffectivePermission(access, "finance.manage") ||
      hasEffectivePermission(access, "finance.approve"));

  if (!access || !canView) {
    return (
      <Card className="p-6 text-sm text-red-700 dark:text-red-300">
        403 — You need <code>finance.view</code>, <code>finance.manage</code>,
        or <code>finance.approve</code> permission to access the club ledger.
      </Card>
    );
  }

  const data = await loadFinancePageData(club.id);
  const eventMap = new Map(data.eventRows.map((e) => [e.id, e.title]));
  const userMap = new Map(data.userRows.map((u) => [u.id, u.fullName]));

  return (
    <FinanceLedger
      clubId={club.id}
      clubSlug={club.slug}
      clubName={club.name}
      canManage={
        hasEffectivePermission(access, "finance.manage") ||
        hasEffectivePermission(access, "finance.approve")
      }
      canApprove={hasEffectivePermission(access, "finance.approve")}
      approvalThresholdPaise={data.thresholdPaise}
      openingBalancePaise={data.openingPaise}
      defaultDateInput={data.defaultDateInput}
      events={data.eventRows.map((e) => ({ id: e.id, title: e.title }))}
      summary={data.summary}
      entries={data.entryRows.map((e) => ({
        id: e.id,
        eventId: e.eventId,
        eventTitle: e.eventId ? (eventMap.get(e.eventId) ?? null) : null,
        entryType: e.entryType as LedgerEntryType,
        category: e.category,
        amountPaise: e.amountPaise,
        description: e.description,
        receiptUrl: e.receiptUrl,
        entryDateIso: e.entryDate.toISOString(),
        status: e.status as LedgerEntryStatus,
        requestedByName: userMap.get(e.requestedBy) ?? e.requestedBy,
        approvedByName: e.approvedBy
          ? (userMap.get(e.approvedBy) ?? e.approvedBy)
          : null,
        rejectionReason: e.rejectionReason,
      }))}
    />
  );
}
