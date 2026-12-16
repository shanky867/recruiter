import { describe, expect, it } from "vitest";
import { computeEventCheckinCode, verifyEventCheckinCode } from "@/lib/phase2/checkin-hmac";
import {
  canRegisterForEvent,
  formatCheckinPayload,
  parseCheckinPayload,
} from "@/lib/phase2/events";
import {
  computeClubFinanceSummary,
  determineInitialEntryStatus,
  paiseToRupees,
  rupeesInputToPaise,
} from "@/lib/phase2/finance";

describe("Phase 2 — Event Management & Record-Keeping Finance Ledger", () => {
  it("converts INR strings to exact integer paise and formats back cleanly", () => {
    expect(rupeesInputToPaise("1,250.50")).toBe(125050);
    expect(rupeesInputToPaise("0")).toBe(0);
    expect(rupeesInputToPaise("99.9")).toBe(9990);
    expect(rupeesInputToPaise("-50")).toBeNull();
    expect(rupeesInputToPaise("12.345")).toBeNull();
    expect(rupeesInputToPaise("abc")).toBeNull();

    expect(paiseToRupees(125050)).toBe("₹1,250.50");
    expect(paiseToRupees(500000)).toBe("₹5,000");
    expect(paiseToRupees(-25000)).toBe("-₹250");
  });

  it("applies threshold approval workflow rules for Income, Expense, and Reimbursements", () => {
    expect(
      determineInitialEntryStatus({
        entryType: "INCOME",
        amountPaise: 900000,
        thresholdPaise: 500000,
        actorCanApprove: false,
      }),
    ).toBe("APPROVED");

    expect(
      determineInitialEntryStatus({
        entryType: "EXPENSE",
        amountPaise: 400000,
        thresholdPaise: 500000,
        actorCanApprove: false,
      }),
    ).toBe("APPROVED");

    expect(
      determineInitialEntryStatus({
        entryType: "EXPENSE",
        amountPaise: 600000,
        thresholdPaise: 500000,
        actorCanApprove: false,
      }),
    ).toBe("PENDING_APPROVAL");

    expect(
      determineInitialEntryStatus({
        entryType: "REIMBURSEMENT",
        amountPaise: 10000,
        thresholdPaise: 500000,
        actorCanApprove: false,
      }),
    ).toBe("PENDING_APPROVAL");

    expect(
      determineInitialEntryStatus({
        entryType: "REIMBURSEMENT",
        amountPaise: 800000,
        thresholdPaise: 500000,
        actorCanApprove: true,
      }),
    ).toBe("APPROVED");
  });

  it("computes club balance, per-event budget vs actuals, and monthly cashflow", () => {
    const summary = computeClubFinanceSummary(
      [
        {
          id: "e1",
          eventId: "ev1",
          entryType: "INCOME",
          category: "SPONSORSHIP",
          amountPaise: 1000000,
          entryDate: "2027-01-10T10:00:00Z",
          status: "APPROVED",
        },
        {
          id: "e2",
          eventId: "ev1",
          entryType: "EXPENSE",
          category: "PRIZES",
          amountPaise: 450000,
          entryDate: "2027-01-12T10:00:00Z",
          status: "APPROVED",
        },
        {
          id: "e3",
          eventId: "ev1",
          entryType: "REIMBURSEMENT",
          category: "FOOD",
          amountPaise: 200000,
          entryDate: "2027-01-14T10:00:00Z",
          status: "PENDING_APPROVAL",
        },
        {
          id: "e4",
          eventId: null,
          entryType: "EXPENSE",
          category: "SOFTWARE",
          amountPaise: 150000,
          entryDate: "2027-02-02T10:00:00Z",
          status: "REJECTED",
        },
      ],
      [{ id: "ev1", title: "HackPESU", budgetAllocatedPaise: 600000 }],
      500000,
    );

    expect(summary.totalIncomePaise).toBe(1000000);
    expect(summary.totalExpensePaise).toBe(450000);
    expect(summary.pendingOutflowPaise).toBe(200000);
    expect(summary.currentBalancePaise).toBe(1050000);
    expect(summary.eventBudgets[0]).toEqual({
      eventId: "ev1",
      eventTitle: "HackPESU",
      budgetPaise: 600000,
      actualIncomePaise: 1000000,
      actualExpensePaise: 450000,
      variancePaise: 150000,
    });
    expect(summary.monthlyCashflow).toEqual([
      {
        month: "2027-01",
        incomePaise: 1000000,
        expensePaise: 450000,
        netPaise: 550000,
      },
    ]);
  });

  it("computes and verifies HMAC event check-in codes and registration gates", () => {
    const evId = "01950000-0000-7000-8000-000000000001";
    const regId = "01950000-0000-7000-8000-000000000002";
    const secret = "event-secret-0123456789";

    const code = computeEventCheckinCode(evId, regId, secret);
    expect(code).toMatch(/^[0-9A-F]{12}$/);
    expect(verifyEventCheckinCode(evId, regId, secret, code)).toBe(true);
    expect(verifyEventCheckinCode(evId, regId, secret, "DEAD0000BEEF")).toBe(
      false,
    );

    const payload = formatCheckinPayload(regId, code);
    expect(parseCheckinPayload(payload)).toEqual({
      registrationId: regId,
      code,
    });
    expect(parseCheckinPayload(regId)).toEqual({
      registrationId: regId,
      code: null,
    });
    expect(parseCheckinPayload("invalid-token")).toBeNull();

    const now = new Date("2027-01-05T10:00:00Z");
    const future = new Date("2027-01-10T10:00:00Z");

    expect(
      canRegisterForEvent({
        status: "PUBLISHED",
        visibility: "INTERNAL",
        isClubMember: false,
        capacity: 50,
        registeredCount: 10,
        endsAt: future,
        now,
      }).ok,
    ).toBe(false);

    expect(
      canRegisterForEvent({
        status: "PUBLISHED",
        visibility: "PUBLIC",
        isClubMember: false,
        capacity: 50,
        registeredCount: 50,
        endsAt: future,
        now,
      }),
    ).toEqual({ ok: true, assignedStatus: "WAITLISTED" });
  });
});
