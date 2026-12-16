"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createLedgerEntryAction,
  reviewLedgerEntryAction,
  updateFinanceSettingsAction,
} from "@/actions/finance";
import { FINANCE_CATEGORIES } from "@/db/schema/phase2";
import {
  paiseToRupees,
  type ClubFinanceSummary,
} from "@/lib/phase2/finance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface LedgerEntryRow {
  id: string;
  eventId: string | null;
  eventTitle: string | null;
  entryType: "INCOME" | "EXPENSE" | "REIMBURSEMENT";
  category: string;
  amountPaise: number;
  description: string;
  receiptUrl: string | null;
  entryDateIso: string;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "REIMBURSED";
  requestedByName: string;
  approvedByName: string | null;
  rejectionReason: string | null;
}

interface FinanceLedgerProps {
  clubId: string;
  clubSlug: string;
  clubName: string;
  canManage: boolean;
  canApprove: boolean;
  approvalThresholdPaise: number;
  openingBalancePaise: number;
  defaultDateInput: string;
  events: Array<{ id: string; title: string }>;
  summary: ClubFinanceSummary;
  entries: LedgerEntryRow[];
}

export function FinanceLedger({
  clubId,
  clubSlug,
  clubName,
  canManage,
  canApprove,
  approvalThresholdPaise,
  openingBalancePaise,
  defaultDateInput,
  events,
  summary,
  entries,
}: FinanceLedgerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [entryType, setEntryType] = useState<
    "INCOME" | "EXPENSE" | "REIMBURSEMENT"
  >("EXPENSE");
  const [category, setCategory] =
    useState<(typeof FINANCE_CATEGORIES)[number]>("FOOD");
  const [amountRupees, setAmountRupees] = useState("");
  const [description, setDescription] = useState("");
  const [receiptUrl, setReceiptUrl] = useState("");
  const [eventId, setEventId] = useState("");
  const [entryDateLocal, setEntryDateLocal] = useState(defaultDateInput);

  const [thresholdRupees, setThresholdRupees] = useState(
    (approvalThresholdPaise / 100).toString(),
  );
  const [openingRupees, setOpeningRupees] = useState(
    (openingBalancePaise / 100).toString(),
  );
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});

  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function handleAddEntry(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const dt = new Date(entryDateLocal);
    if (Number.isNaN(dt.getTime())) {
      setFeedback({ ok: false, message: "Enter a valid date." });
      return;
    }

    startTransition(async () => {
      const res = await createLedgerEntryAction({
        clubId,
        clubSlug,
        eventId,
        entryType,
        category,
        amountRupees,
        description,
        receiptUrl,
        entryDateIso: dt.toISOString(),
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Updated.",
      });
      if (res.ok) {
        setAmountRupees("");
        setDescription("");
        setReceiptUrl("");
        router.refresh();
      }
    });
  }

  function handleReview(
    entryId: string,
    decision: "APPROVE" | "REJECT" | "MARK_REIMBURSED",
  ) {
    setFeedback(null);
    startTransition(async () => {
      const res = await reviewLedgerEntryAction({
        clubId,
        clubSlug,
        entryId,
        decision,
        reason: rejectDrafts[entryId],
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Updated.",
      });
      if (res.ok) router.refresh();
    });
  }

  function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await updateFinanceSettingsAction({
        clubId,
        clubSlug,
        thresholdRupees,
        openingBalanceRupees: openingRupees,
      });
      setFeedback({
        ok: res.ok,
        message: res.message ?? res.error ?? "Updated.",
      });
      if (res.ok) router.refresh();
    });
  }

  const pendingEntries = entries.filter((e) => e.status === "PENDING_APPROVAL");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            Treasurer Dashboard &amp; Record-Keeping Ledger
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Internal accounting, receipts, per-event budgets, and threshold
            expense approvals for {clubName} (no live payment gateway).
          </p>
        </div>

        <a href={`/api/export/finance?clubId=${encodeURIComponent(clubId)}`}>
          <Button size="sm" variant="outline">
            Export Ledger CSV
          </Button>
        </a>
      </div>

      {/* KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Current Ledger Balance</p>
          <p className="mt-1 text-2xl font-bold">
            {paiseToRupees(summary.currentBalancePaise)}
          </p>
          <p className="text-[11px] text-slate-500">
            Opening: {paiseToRupees(summary.openingBalancePaise)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Approved Income</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">
            {paiseToRupees(summary.totalIncomePaise)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Approved Outflow</p>
          <p className="mt-1 text-2xl font-bold text-red-600">
            {paiseToRupees(summary.totalExpensePaise)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Pending Approvals</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">
            {paiseToRupees(summary.pendingOutflowPaise)}
          </p>
          <p className="text-[11px] text-slate-500">
            {pendingEntries.length} item(s) awaiting Head/Vice-Head
          </p>
        </Card>
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-2.5 text-sm ${
            feedback.ok
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Pending Approvals Queue */}
      {pendingEntries.length > 0 && (
        <Card className="border-amber-300 dark:border-amber-800">
          <CardHeader>
            <CardTitle className="text-base">
              Pending Approval Queue ({pendingEntries.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingEntries.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/20"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="warning">{entry.entryType}</Badge>
                    <span className="font-mono text-sm font-bold">
                      {paiseToRupees(entry.amountPaise)}
                    </span>
                    <span className="font-semibold">{entry.description}</span>
                  </div>
                  <p className="text-slate-500">
                    {entry.category} · Requested by {entry.requestedByName}
                    {entry.eventTitle ? ` · Event: ${entry.eventTitle}` : ""}
                    {entry.receiptUrl ? (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          href={entry.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          Receipt ↗
                        </a>
                      </>
                    ) : null}
                  </p>
                </div>

                {canApprove && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleReview(entry.id, "APPROVE")}
                    >
                      Approve
                    </Button>
                    <Input
                      value={rejectDrafts[entry.id] ?? ""}
                      onChange={(e) =>
                        setRejectDrafts((prev) => ({
                          ...prev,
                          [entry.id]: e.target.value,
                        }))
                      }
                      placeholder="Rejection reason..."
                      className="h-8 w-40 text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={isPending}
                      onClick={() => handleReview(entry.id, "REJECT")}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Record Transaction & Approval Settings */}
      <div className="grid gap-6 lg:grid-cols-3">
        {canManage && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">
                Record Income / Expense / Reimbursement
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddEntry} className="space-y-3">
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="space-y-1">
                    <Label>Type</Label>
                    <select
                      value={entryType}
                      onChange={(e) =>
                        setEntryType(
                          e.target.value as
                            | "INCOME"
                            | "EXPENSE"
                            | "REIMBURSEMENT",
                        )
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="INCOME">INCOME</option>
                      <option value="EXPENSE">EXPENSE</option>
                      <option value="REIMBURSEMENT">REIMBURSEMENT</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label>Category</Label>
                    <select
                      value={category}
                      onChange={(e) =>
                        setCategory(
                          e.target.value as (typeof FINANCE_CATEGORIES)[number],
                        )
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {FINANCE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label>Amount (INR ₹)</Label>
                    <Input
                      required
                      value={amountRupees}
                      onChange={(e) => setAmountRupees(e.target.value)}
                      placeholder="1250.00"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Entry Date</Label>
                    <Input
                      type="date"
                      required
                      value={entryDateLocal}
                      onChange={(e) => setEntryDateLocal(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-1 md:col-span-2">
                    <Label>Description</Label>
                    <Input
                      required
                      minLength={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. Print banners for Hackathon"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Linked Event (optional)</Label>
                    <select
                      value={eventId}
                      onChange={(e) => setEventId(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="">General Club Fund</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex-1 space-y-1">
                    <Label>Receipt Link (https:// Google Drive / URL opt)</Label>
                    <Input
                      type="url"
                      value={receiptUrl}
                      onChange={(e) => setReceiptUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="h-9 text-xs"
                    />
                  </div>

                  <Button type="submit" size="sm" disabled={isPending}>
                    {isPending ? "Recording..." : "Record Entry"}
                  </Button>
                </div>

                <p className="text-[11px] text-slate-500">
                  Expenses above {paiseToRupees(approvalThresholdPaise)} and all
                  reimbursements require Head/Vice-Head approval unless recorded
                  by an approver.
                </p>
              </form>
            </CardContent>
          </Card>
        )}

        {canApprove && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ledger Policy Settings</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveSettings} className="space-y-3">
                <div className="space-y-1">
                  <Label>Auto-Approval Threshold (₹)</Label>
                  <Input
                    required
                    value={thresholdRupees}
                    onChange={(e) => setThresholdRupees(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Opening Balance (₹)</Label>
                  <Input
                    required
                    value={openingRupees}
                    onChange={(e) => setOpeningRupees(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <Button type="submit" size="sm" variant="outline" disabled={isPending}>
                  Save Finance Policy
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Event Budget vs Actuals + Monthly Rollup */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="overflow-x-auto">
          <CardHeader>
            <CardTitle className="text-base">Event Budgets vs Actuals</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2">Event</th>
                  <th className="py-2 text-right">Budget</th>
                  <th className="py-2 text-right">Spend</th>
                  <th className="py-2 text-right">Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {summary.eventBudgets.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-slate-500">
                      No events created yet.
                    </td>
                  </tr>
                ) : (
                  summary.eventBudgets.map((eb) => (
                    <tr key={eb.eventId}>
                      <td className="py-2 font-medium">{eb.eventTitle}</td>
                      <td className="py-2 text-right font-mono">
                        {paiseToRupees(eb.budgetPaise)}
                      </td>
                      <td className="py-2 text-right font-mono">
                        {paiseToRupees(eb.actualExpensePaise)}
                      </td>
                      <td
                        className={`py-2 text-right font-mono font-semibold ${
                          eb.variancePaise < 0
                            ? "text-red-600"
                            : "text-emerald-600"
                        }`}
                      >
                        {paiseToRupees(eb.variancePaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="overflow-x-auto">
          <CardHeader>
            <CardTitle className="text-base">Monthly Cashflow Report</CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2">Month</th>
                  <th className="py-2 text-right">Income</th>
                  <th className="py-2 text-right">Expense</th>
                  <th className="py-2 text-right">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {summary.monthlyCashflow.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-slate-500">
                      No approved ledger transactions yet.
                    </td>
                  </tr>
                ) : (
                  summary.monthlyCashflow.map((mc) => (
                    <tr key={mc.month}>
                      <td className="py-2 font-mono">{mc.month}</td>
                      <td className="py-2 text-right font-mono text-emerald-600">
                        {paiseToRupees(mc.incomePaise)}
                      </td>
                      <td className="py-2 text-right font-mono text-red-600">
                        {paiseToRupees(mc.expensePaise)}
                      </td>
                      <td className="py-2 text-right font-mono font-semibold">
                        {paiseToRupees(mc.netPaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      {/* Full Ledger */}
      <Card className="overflow-x-auto">
        <CardHeader>
          <CardTitle className="text-base">
            Complete Club Ledger ({entries.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
              <tr>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Type / Cat</th>
                <th className="p-2.5">Description</th>
                <th className="p-2.5 text-right">Amount</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {entries.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="p-6 text-center text-sm text-slate-500"
                  >
                    No ledger entries recorded yet.
                  </td>
                </tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap p-2.5 text-slate-500">
                      {new Date(e.entryDateIso).toLocaleDateString("en-IN")}
                    </td>
                    <td className="p-2.5">
                      <span className="font-semibold">{e.entryType}</span>
                      <p className="text-[11px] text-slate-500">{e.category}</p>
                    </td>
                    <td className="p-2.5">
                      <p className="font-medium">{e.description}</p>
                      <p className="text-[11px] text-slate-500">
                        By {e.requestedByName}
                        {e.eventTitle ? ` · ${e.eventTitle}` : ""}
                        {e.receiptUrl ? (
                          <>
                            {" "}
                            ·{" "}
                            <a
                              href={e.receiptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 hover:underline"
                            >
                              Receipt ↗
                            </a>
                          </>
                        ) : null}
                      </p>
                      {e.rejectionReason && (
                        <p className="text-red-600">
                          Rejected: {e.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td
                      className={`p-2.5 text-right font-mono font-semibold ${
                        e.entryType === "INCOME"
                          ? "text-emerald-600"
                          : "text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      {e.entryType === "INCOME" ? "+" : "-"}
                      {paiseToRupees(e.amountPaise)}
                    </td>
                    <td className="p-2.5">
                      <Badge
                        variant={
                          e.status === "APPROVED" || e.status === "REIMBURSED"
                            ? "success"
                            : e.status === "PENDING_APPROVAL"
                              ? "warning"
                              : "destructive"
                        }
                      >
                        {e.status}
                      </Badge>
                    </td>
                    <td className="p-2.5">
                      {canApprove &&
                        e.entryType === "REIMBURSEMENT" &&
                        e.status === "APPROVED" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isPending}
                            onClick={() =>
                              handleReview(e.id, "MARK_REIMBURSED")
                            }
                          >
                            Mark Reimbursed
                          </Button>
                        )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
