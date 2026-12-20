import { describe, expect, it } from "vitest";
import { advanceRecurringDate, collectDueOccurrences } from "@/lib/recurring-engine";
import {
  calculateEmiMinor,
  getNextEmiBreakdown,
  simulateLoanPrepayment,
} from "@/lib/amortization";
import {
  buildSettlementSuggestions,
  calculateEffectiveBudgetLimit,
} from "@/lib/finance-engine";
import { buildFallbackRates, convertMinorUnits } from "@/lib/fx";
import type { LoanRecord, RecurringRuleRecord, SplitExpenseRecord, TransactionRecord } from "@/lib/db";

describe("B1: Recurring Rules Engine", () => {
  it("clamps monthly dates safely at month end (Jan 31 -> Feb 28)", () => {
    expect(advanceRecurringDate("2026-01-31", "monthly", 31)).toBe("2026-02-28");
    expect(advanceRecurringDate("2026-02-28", "monthly", 31)).toBe("2026-03-31");
  });

  it("collects missed occurrences with deterministic IDs and advances nextDate", () => {
    const rule: RecurringRuleRecord = {
      id: "rule-rent",
      title: "Apartment Rent",
      type: "expense",
      amountMinor: 1800000,
      categoryId: "cat-rent",
      accountId: "acc-bank",
      frequency: "monthly",
      dayOfMonth: 5,
      nextDate: "2026-04-05",
      autoPost: true,
      active: true,
      tags: ["home"],
      createdAt: 1,
    };

    const { occurrences, nextDateAfter } = collectDueOccurrences(rule, "2026-06-10");
    expect(occurrences.map((o) => o.dueDate)).toEqual([
      "2026-04-05",
      "2026-05-05",
      "2026-06-05",
    ]);
    expect(occurrences[0].txnId).toBe("rec-rule-rent-2026-04-05");
    expect(nextDateAfter).toBe("2026-07-05");
  });
});

describe("B2: Real Budget Rollover", () => {
  it("carries unspent budget over a 3-month chain and caps at 1x baseLimit", () => {
    const txns: TransactionRecord[] = [
      {
        id: "t1",
        type: "expense",
        amountMinor: 600000, // ₹6,000 spent in Mar (base ₹8,000 -> ₹2,000 unspent)
        categoryId: "cat-food",
        accountId: "acc-upi",
        note: "Food",
        date: "2026-03-10",
        tags: [],
        deletedAt: null,
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "t2",
        type: "expense",
        amountMinor: 700000, // ₹7,000 spent in Apr (eff ₹10,000 -> ₹3,000 unspent)
        categoryId: "cat-food",
        accountId: "acc-upi",
        note: "Food",
        date: "2026-04-12",
        tags: [],
        deletedAt: null,
        createdAt: 2,
        updatedAt: 2,
      },
      {
        id: "t3",
        type: "expense",
        amountMinor: 900000, // ₹9,000 spent in May (eff ₹11,000 -> ₹2,000 unspent)
        categoryId: "cat-food",
        accountId: "acc-upi",
        note: "Food",
        date: "2026-05-15",
        tags: [],
        deletedAt: null,
        createdAt: 3,
        updatedAt: 3,
      },
    ];

    const res = calculateEffectiveBudgetLimit({
      categoryId: "cat-food",
      monthKey: "2026-06",
      baseLimitMinor: 800000, // ₹8,000
      rollover: true,
      transactions: txns,
      lookbackMonths: 3,
    });

    expect(res.rolloverMinor).toBe(200000); // ₹2,000 carried into June
    expect(res.effectiveLimitMinor).toBe(1000000); // ₹10,000 effective
  });
});

describe("B4: Loan Amortization & Prepayment Simulator", () => {
  it("matches standard reducing-balance EMI formula", () => {
    // ₹1,00,000 @ 12% p.a. for 12 months => EMI ≈ ₹8,884.88 (888488 paise)
    const emi = calculateEmiMinor(10000000, 12, 12);
    expect(emi).toBeGreaterThanOrEqual(888480);
    expect(emi).toBeLessThanOrEqual(888500);
  });

  it("splits EMI into exact interest & principal and simulates prepayment savings", () => {
    const loan: LoanRecord = {
      id: "l1",
      name: "Bike Loan",
      lender: "HDFC",
      principalMinor: 10000000, // ₹1,00,000
      paidMinor: 0,
      emiMinor: 500000, // ₹5,000/mo
      interestRatePct: 12, // 1%/mo -> ₹1,000 first month interest
      dueDayOfMonth: 5,
      tenureMonths: 24,
      paidMonths: 0,
      createdAt: 1,
    };

    const next = getNextEmiBreakdown(loan);
    expect(next.interestMinor).toBe(100000); // ₹1,000
    expect(next.principalMinor).toBe(400000); // ₹4,000

    const sim = simulateLoanPrepayment(loan, 200000); // +₹2,000/mo extra
    expect(sim.monthsSaved).toBeGreaterThan(5);
    expect(sim.interestSavedMinor).toBeGreaterThan(200000);
  });
});

describe("B5 & B6: Split Settlement Suggestions & Multi-Currency FX", () => {
  it("produces clean settle-up suggestions", () => {
    const splits: SplitExpenseRecord[] = [
      {
        id: "s1",
        title: "Trip",
        totalMinor: 1200000,
        paidBy: "You",
        date: "2026-06-01",
        createdAt: 1,
        participants: [
          { name: "You", shareMinor: 600000, settled: true },
          { name: "Rohan", shareMinor: 600000, settled: false },
        ],
      },
    ];
    const suggestions = buildSettlementSuggestions(splits);
    expect(suggestions).toEqual([{ from: "Rohan", to: "You", amountMinor: 600000 }]);
  });

  it("converts USD minor units to INR accurately using FX snapshot", () => {
    const snap = buildFallbackRates("INR");
    // $10.00 (1000 cents) * 85 = ₹850.00 (85000 paise)
    expect(convertMinorUnits(1000, "USD", "INR", snap)).toBe(85000);
    expect(convertMinorUnits(5000, "INR", "INR", snap)).toBe(5000);
  });
});
