import { desc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  clubs,
  events,
  financeLedgerEntries,
  profiles,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import { paiseToRupees } from "@/lib/phase2/finance";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import { getUserClubAccess } from "@/lib/rbac/server";
import { buildCsvString } from "@/lib/recruitment/csv";
import { appendAuditLog } from "@/lib/security/audit";

const querySchema = z.object({
  clubId: z.string().uuid(),
});

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  const parsed = querySchema.safeParse({
    clubId: req.nextUrl.searchParams.get("clubId"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid clubId" }, { status: 400 });
  }
  const { clubId } = parsed.data;

  const access = await getUserClubAccess(ctx.effectiveUserId, clubId);
  const canView =
    access &&
    (hasEffectivePermission(access, "finance.view") ||
      hasEffectivePermission(access, "finance.manage") ||
      hasEffectivePermission(access, "finance.approve"));

  if (!canView) {
    return NextResponse.json(
      { error: "Forbidden: finance.view permission required" },
      { status: 403 },
    );
  }

  const [clubRows, entries, eventRows, userRows] = await Promise.all([
    dbAdmin.select().from(clubs).where(eq(clubs.id, clubId)).limit(1),
    dbAdmin
      .select()
      .from(financeLedgerEntries)
      .where(eq(financeLedgerEntries.clubId, clubId))
      .orderBy(desc(financeLedgerEntries.entryDate)),
    dbAdmin
      .select({ id: events.id, title: events.title })
      .from(events)
      .where(eq(events.clubId, clubId)),
    dbAdmin.select({ id: profiles.id, fullName: profiles.fullName }).from(profiles),
  ]);

  const club = clubRows[0];
  if (!club) {
    return NextResponse.json({ error: "Club not found" }, { status: 404 });
  }

  const eventMap = new Map(eventRows.map((e) => [e.id, e.title]));
  const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));

  const headersList = [
    "Entry ID",
    "Date (UTC)",
    "Type",
    "Category",
    "Amount (INR)",
    "Status",
    "Event",
    "Description",
    "Receipt URL",
    "Requested By",
    "Approved By",
    "Rejection Reason",
  ];

  const rows = entries.map((e) => [
    e.id,
    e.entryDate.toISOString(),
    e.entryType,
    e.category,
    paiseToRupees(e.amountPaise),
    e.status,
    e.eventId ? (eventMap.get(e.eventId) ?? "") : "",
    e.description,
    e.receiptUrl ?? "",
    userMap.get(e.requestedBy) ?? e.requestedBy,
    e.approvedBy ? (userMap.get(e.approvedBy) ?? e.approvedBy) : "",
    e.rejectionReason ?? "",
  ]);

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    null;

  await appendAuditLog({
    clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "finance.export_csv",
    targetType: "club",
    targetId: clubId,
    diffJson: { exportedCount: rows.length },
    ip,
  });

  const csvBody = buildCsvString(headersList, rows);
  const safeFilename = `${club.slug}-finance-ledger.csv`.replace(
    /[^a-zA-Z0-9._-]/g,
    "-",
  );

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "no-store",
    },
  });
}
