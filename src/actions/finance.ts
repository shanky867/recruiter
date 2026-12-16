"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { dbAdmin } from "@/db";
import {
  clubFinanceSettings,
  clubMembers,
  clubRolePermissions,
  clubs,
  events,
  FINANCE_CATEGORIES,
  financeLedgerEntries,
  memberRoleAssignments,
  notifications,
} from "@/db/schema";
import { getAuthContext } from "@/lib/auth/context";
import {
  determineInitialEntryStatus,
  paiseToRupees,
  rupeesInputToPaise,
} from "@/lib/phase2/finance";
import { hasEffectivePermission } from "@/lib/rbac/constants";
import { assertClubPermission, getUserClubAccess } from "@/lib/rbac/server";
import { appendAuditLog } from "@/lib/security/audit";
import { httpsUrlSchema } from "@/lib/security/validators";

export interface FinanceActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

async function clientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    hdrs.get("x-real-ip") ??
    null
  );
}

const optionalHttpsUrl = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || httpsUrlSchema.safeParse(v).success,
    "Receipt URL must start with https://",
  );

const entrySchema = z.object({
  clubId: z.string().uuid(),
  clubSlug: z.string().min(1),
  eventId: z.string().uuid().optional().or(z.literal("")),
  entryType: z.enum(["INCOME", "EXPENSE", "REIMBURSEMENT"]),
  category: z.enum(FINANCE_CATEGORIES),
  amountRupees: z.string().min(1),
  description: z.string().trim().min(3, "Description min 3 chars").max(500),
  receiptUrl: optionalHttpsUrl.optional().default(""),
  entryDateIso: z.string().min(1),
});

export async function updateFinanceSettingsAction(input: {
  clubId: string;
  clubSlug: string;
  thresholdRupees: string;
  openingBalanceRupees: string;
}): Promise<FinanceActionResult> {
  const thresholdPaise = rupeesInputToPaise(input.thresholdRupees);
  const openingPaise = rupeesInputToPaise(input.openingBalanceRupees);
  if (thresholdPaise === null || openingPaise === null) {
    return { ok: false, error: "Invalid currency input (INR)." };
  }

  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "finance.approve");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const now = new Date();
  await dbAdmin
    .insert(clubFinanceSettings)
    .values({
      clubId: input.clubId,
      approvalThresholdPaise: thresholdPaise,
      openingBalancePaise: openingPaise,
      updatedBy: ctx!.effectiveUserId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: clubFinanceSettings.clubId,
      set: {
        approvalThresholdPaise: thresholdPaise,
        openingBalancePaise: openingPaise,
        updatedBy: ctx!.effectiveUserId,
        updatedAt: now,
      },
    });

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "finance.settings_update",
    targetType: "club_finance_settings",
    targetId: input.clubId,
    diffJson: { thresholdPaise, openingPaise },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/finance`);
  return { ok: true, message: "Finance settings updated." };
}

export async function createLedgerEntryAction(input: {
  clubId: string;
  clubSlug: string;
  eventId?: string;
  entryType: "INCOME" | "EXPENSE" | "REIMBURSEMENT";
  category: (typeof FINANCE_CATEGORIES)[number];
  amountRupees: string;
  description: string;
  receiptUrl?: string;
  entryDateIso: string;
}): Promise<FinanceActionResult> {
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid ledger entry.",
    };
  }
  const data = parsed.data;

  const amountPaise = rupeesInputToPaise(data.amountRupees);
  if (amountPaise === null || amountPaise <= 0) {
    return { ok: false, error: "Amount must be greater than zero." };
  }

  const entryDate = new Date(data.entryDateIso);
  if (Number.isNaN(entryDate.getTime())) {
    return { ok: false, error: "Invalid entry date." };
  }

  const ctx = await getAuthContext();
  if (!ctx) return { ok: false, error: "Authentication required." };

  const access = await getUserClubAccess(ctx.effectiveUserId, data.clubId);
  const canManage =
    access &&
    (hasEffectivePermission(access, "finance.manage") ||
      hasEffectivePermission(access, "finance.approve"));
  if (!access || !canManage) {
    return { ok: false, error: "Missing finance.manage permission." };
  }

  if (data.eventId) {
    const [ev] = await dbAdmin
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, data.eventId), eq(events.clubId, data.clubId)))
      .limit(1);
    if (!ev) {
      return { ok: false, error: "Linked event does not belong to this club." };
    }
  }

  const [settings] = await dbAdmin
    .select()
    .from(clubFinanceSettings)
    .where(eq(clubFinanceSettings.clubId, data.clubId))
    .limit(1);

  const thresholdPaise = settings?.approvalThresholdPaise ?? 500000;
  const actorCanApprove = hasEffectivePermission(access, "finance.approve");
  const status = determineInitialEntryStatus({
    entryType: data.entryType,
    amountPaise,
    thresholdPaise,
    actorCanApprove,
  });

  const now = new Date();
  const [created] = await dbAdmin
    .insert(financeLedgerEntries)
    .values({
      clubId: data.clubId,
      eventId: data.eventId || null,
      entryType: data.entryType,
      category: data.category,
      amountPaise,
      description: data.description,
      receiptUrl: data.receiptUrl || null,
      entryDate,
      status,
      requestedBy: ctx.effectiveUserId,
      approvedBy: status === "APPROVED" ? ctx.effectiveUserId : null,
      approvedAt: status === "APPROVED" ? now : null,
    })
    .returning({ id: financeLedgerEntries.id });

  if (status === "PENDING_APPROVAL") {
    const [clubRow] = await dbAdmin
      .select({ name: clubs.name })
      .from(clubs)
      .where(eq(clubs.id, data.clubId))
      .limit(1);

    const approvers = await dbAdmin
      .select({ userId: clubMembers.userId })
      .from(clubMembers)
      .innerJoin(
        memberRoleAssignments,
        eq(memberRoleAssignments.clubMemberId, clubMembers.id),
      )
      .innerJoin(
        clubRolePermissions,
        eq(clubRolePermissions.roleId, memberRoleAssignments.clubRoleId),
      )
      .where(
        and(
          eq(clubMembers.clubId, data.clubId),
          eq(clubMembers.status, "ACTIVE"),
          eq(clubRolePermissions.permissionKey, "finance.approve"),
        ),
      );

    const approverIds = Array.from(new Set(approvers.map((a) => a.userId)));
    if (approverIds.length > 0) {
      await dbAdmin.insert(notifications).values(
        approverIds.map((userId) => ({
          userId,
          clubId: data.clubId,
          type: "FINANCE_APPROVAL_NEEDED",
          title: `Expense approval needed: ${clubRow?.name ?? "Club"}`,
          body: `${data.entryType} of ${paiseToRupees(amountPaise)} (${data.description}) awaiting approval.`,
          actionUrl: `/club/${data.clubSlug}/finance`,
        })),
      );
    }
  }

  await appendAuditLog({
    clubId: data.clubId,
    actorUserId: ctx.realActorId,
    impersonatedUserId: ctx.isImpersonating ? ctx.effectiveUserId : null,
    action: "finance.entry_create",
    targetType: "finance_ledger_entry",
    targetId: created.id,
    diffJson: {
      entryType: data.entryType,
      category: data.category,
      amountPaise,
      status,
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${data.clubSlug}/finance`);
  return {
    ok: true,
    message:
      status === "PENDING_APPROVAL"
        ? `Recorded ${paiseToRupees(amountPaise)} — sent to Head/Vice-Head for approval.`
        : `Recorded ${paiseToRupees(amountPaise)} (${status}).`,
  };
}

export async function reviewLedgerEntryAction(input: {
  clubId: string;
  clubSlug: string;
  entryId: string;
  decision: "APPROVE" | "REJECT" | "MARK_REIMBURSED";
  reason?: string;
}): Promise<FinanceActionResult> {
  const ctx = await getAuthContext();
  try {
    await assertClubPermission(ctx, input.clubId, "finance.approve");
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  const [entry] = await dbAdmin
    .select()
    .from(financeLedgerEntries)
    .where(
      and(
        eq(financeLedgerEntries.id, input.entryId),
        eq(financeLedgerEntries.clubId, input.clubId),
      ),
    )
    .limit(1);

  if (!entry) return { ok: false, error: "Ledger entry not found." };

  const now = new Date();
  if (input.decision === "MARK_REIMBURSED") {
    if (entry.entryType !== "REIMBURSEMENT" || entry.status !== "APPROVED") {
      return {
        ok: false,
        error: "Only APPROVED reimbursement requests can be marked reimbursed.",
      };
    }
    await dbAdmin
      .update(financeLedgerEntries)
      .set({
        status: "REIMBURSED",
        reimbursedAt: now,
        updatedAt: now,
      })
      .where(eq(financeLedgerEntries.id, entry.id));
  } else {
    if (entry.status !== "PENDING_APPROVAL") {
      return {
        ok: false,
        error: "Only PENDING_APPROVAL entries can be approved or rejected.",
      };
    }
    if (input.decision === "REJECT" && (input.reason ?? "").trim().length < 3) {
      return {
        ok: false,
        error: "Provide a brief rejection reason (min 3 characters).",
      };
    }
    await dbAdmin
      .update(financeLedgerEntries)
      .set({
        status: input.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        approvedBy: ctx!.effectiveUserId,
        approvedAt: now,
        rejectionReason:
          input.decision === "REJECT" ? (input.reason ?? "").trim() : null,
        updatedAt: now,
      })
      .where(eq(financeLedgerEntries.id, entry.id));
  }

  await dbAdmin.insert(notifications).values({
    userId: entry.requestedBy,
    clubId: input.clubId,
    type: `FINANCE_${input.decision}`,
    title: `Finance entry ${input.decision.toLowerCase().replace("_", " ")}`,
    body: `${paiseToRupees(entry.amountPaise)} — ${entry.description}`,
    actionUrl: `/club/${input.clubSlug}/finance`,
  });

  await appendAuditLog({
    clubId: input.clubId,
    actorUserId: ctx!.realActorId,
    impersonatedUserId: ctx!.isImpersonating ? ctx!.effectiveUserId : null,
    action: "finance.entry_review",
    targetType: "finance_ledger_entry",
    targetId: entry.id,
    diffJson: {
      decision: input.decision,
      reason: input.reason ?? null,
    },
    ip: await clientIp(),
  });

  revalidatePath(`/club/${input.clubSlug}/finance`);
  return { ok: true, message: "Ledger entry updated." };
}
