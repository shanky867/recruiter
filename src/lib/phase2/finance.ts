export type LedgerEntryType = "INCOME" | "EXPENSE" | "REIMBURSEMENT";
export type LedgerEntryStatus =
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "REIMBURSED";

export function rupeesInputToPaise(raw: string | number): number | null {
  const str = String(raw).trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(str)) return null;
  const parsed = Math.round(Number(str) * 100);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

export function paiseToRupees(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const formatted = whole.toLocaleString("en-IN");
  return frac === 0
    ? `${sign}₹${formatted}`
    : `${sign}₹${formatted}.${String(frac).padStart(2, "0")}`;
}

export function determineInitialEntryStatus(input: {
  entryType: LedgerEntryType;
  amountPaise: number;
  thresholdPaise: number;
  actorCanApprove: boolean;
}): LedgerEntryStatus {
  if (input.entryType === "INCOME") {
    return "APPROVED";
  }
  if (input.actorCanApprove) {
    return "APPROVED";
  }
  if (input.entryType === "EXPENSE" && input.amountPaise <= input.thresholdPaise) {
    return "APPROVED";
  }
  return "PENDING_APPROVAL";
}

export interface SummaryLedgerEntryInput {
  id: string;
  eventId: string | null;
  entryType: LedgerEntryType;
  category: string;
  amountPaise: number;
  entryDate: Date | string;
  status: LedgerEntryStatus;
}

export interface SummaryEventInput {
  id: string;
  title: string;
  budgetAllocatedPaise: number;
}

export interface EventBudgetRow {
  eventId: string;
  eventTitle: string;
  budgetPaise: number;
  actualIncomePaise: number;
  actualExpensePaise: number;
  variancePaise: number;
}

export interface MonthlyCashflowRow {
  month: string;
  incomePaise: number;
  expensePaise: number;
  netPaise: number;
}

export interface ClubFinanceSummary {
  openingBalancePaise: number;
  totalIncomePaise: number;
  totalExpensePaise: number;
  pendingOutflowPaise: number;
  currentBalancePaise: number;
  eventBudgets: EventBudgetRow[];
  monthlyCashflow: MonthlyCashflowRow[];
}

export function computeClubFinanceSummary(
  entries: readonly SummaryLedgerEntryInput[],
  eventsList: readonly SummaryEventInput[],
  openingBalancePaise: number,
): ClubFinanceSummary {
  let totalIncomePaise = 0;
  let totalExpensePaise = 0;
  let pendingOutflowPaise = 0;

  const eventMap = new Map<string, EventBudgetRow>();
  for (const ev of eventsList) {
    eventMap.set(ev.id, {
      eventId: ev.id,
      eventTitle: ev.title,
      budgetPaise: ev.budgetAllocatedPaise,
      actualIncomePaise: 0,
      actualExpensePaise: 0,
      variancePaise: ev.budgetAllocatedPaise,
    });
  }

  const monthMap = new Map<string, MonthlyCashflowRow>();

  for (const entry of entries) {
    if (entry.status === "REJECTED") continue;

    if (entry.status === "PENDING_APPROVAL") {
      if (entry.entryType !== "INCOME") {
        pendingOutflowPaise += entry.amountPaise;
      }
      continue;
    }

    // APPROVED or REIMBURSED
    const d =
      entry.entryDate instanceof Date
        ? entry.entryDate
        : new Date(entry.entryDate);
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const mRow = monthMap.get(month) ?? {
      month,
      incomePaise: 0,
      expensePaise: 0,
      netPaise: 0,
    };

    if (entry.entryType === "INCOME") {
      totalIncomePaise += entry.amountPaise;
      mRow.incomePaise += entry.amountPaise;
      mRow.netPaise += entry.amountPaise;
      if (entry.eventId && eventMap.has(entry.eventId)) {
        eventMap.get(entry.eventId)!.actualIncomePaise += entry.amountPaise;
      }
    } else {
      totalExpensePaise += entry.amountPaise;
      mRow.expensePaise += entry.amountPaise;
      mRow.netPaise -= entry.amountPaise;
      if (entry.eventId && eventMap.has(entry.eventId)) {
        const eb = eventMap.get(entry.eventId)!;
        eb.actualExpensePaise += entry.amountPaise;
        eb.variancePaise = eb.budgetPaise - eb.actualExpensePaise;
      }
    }

    monthMap.set(month, mRow);
  }

  const monthlyCashflow = Array.from(monthMap.values()).sort((a, b) =>
    a.month < b.month ? 1 : -1,
  );

  return {
    openingBalancePaise,
    totalIncomePaise,
    totalExpensePaise,
    pendingOutflowPaise,
    currentBalancePaise: openingBalancePaise + totalIncomePaise - totalExpensePaise,
    eventBudgets: Array.from(eventMap.values()),
    monthlyCashflow,
  };
}
