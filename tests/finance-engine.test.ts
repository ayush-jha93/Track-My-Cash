import { describe, expect, it } from "vitest";
import { calcRoundUpMinor, formatMoney, toMinorUnits } from "@/lib/money";
import { daysLeftInMonth, isInMonth, parseLocalDate, toYMD } from "@/lib/dates";
import { parseQuickAdd } from "@/lib/quick-add-parser";
import {
  calculateLoanProgress,
  calculateSafeToSpend,
  calculateSpendingStreaks,
  calculateSplitBalances,
  computeAccountBalances,
  detectSubscriptions,
} from "@/lib/finance-engine";
import { parseReceiptText } from "@/lib/receipt-parser";
import type { AccountRecord, LoanRecord, SplitExpenseRecord, TransactionRecord } from "@/lib/db";

describe("money math (integer minor units)", () => {
  it("avoids floating point drift on 0.1 + 0.2", () => {
    const sum = toMinorUnits(0.1) + toMinorUnits(0.2);
    expect(sum).toBe(30);
    expect(formatMoney(sum, "USD")).toBe("$0.30");
  });

  it("formats INR cleanly", () => {
    expect(formatMoney(12500000, "INR", { hideDecimalsIfWhole: true })).toBe("₹1,25,000");
  });

  it("calculates round-up savings correctly", () => {
    expect(calcRoundUpMinor(18700, 10000)).toBe(1300); // ₹187 -> ₹13
    expect(calcRoundUpMinor(20000, 10000)).toBe(0); // exact multiple -> 0
  });
});

describe("timezone-safe local dates", () => {
  it("parses YYYY-MM-DD in local time without shifting month", () => {
    const d = parseLocalDate("2026-03-01");
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(2);
    expect(d.getDate()).toBe(1);
    expect(toYMD(d)).toBe("2026-03-01");
    expect(isInMonth("2026-03-01", "2026-03")).toBe(true);
  });

  it("computes days left in month including today", () => {
    expect(daysLeftInMonth(new Date(2026, 2, 31))).toBe(1);
    expect(daysLeftInMonth(new Date(2026, 2, 22))).toBe(10);
  });
});

describe("Quick Add natural language parser", () => {
  const ref = new Date(2026, 5, 15); // 2026-06-15

  it("parses expense with yesterday and tags", () => {
    const res = parseQuickAdd("chai 40 yesterday #office", ref);
    expect(res).not.toBeNull();
    expect(res?.type).toBe("expense");
    expect(res?.amountMinor).toBe(4000);
    expect(res?.date).toBe("2026-06-14");
    expect(res?.suggestedCategoryName).toBe("Food & Dining");
    expect(res?.tags).toEqual(["office"]);
  });

  it("parses income with + prefix and k suffix", () => {
    const res = parseQuickAdd("+85k salary", ref);
    expect(res?.type).toBe("income");
    expect(res?.amountMinor).toBe(8500000);
    expect(res?.suggestedCategoryName).toBe("Salary");
  });

  it("parses relative days ago", () => {
    const res = parseQuickAdd("uber 230 2 days ago", ref);
    expect(res?.date).toBe("2026-06-13");
    expect(res?.suggestedCategoryName).toBe("Transport");
  });
});

describe("Safe-to-Spend Today", () => {
  it("computes healthy daily allowance after upcoming bills", () => {
    const res = calculateSafeToSpend({
      monthlyBudgetMinor: 5000000, // ₹50,000
      spentThisMonthMinor: 2000000, // ₹20,000
      upcomingBillsMinor: 500000, // ₹5,000
      refDate: new Date(2026, 5, 21), // 10 days left in June (21..30)
    });
    expect(res.daysLeft).toBe(10);
    expect(res.remainingMinor).toBe(2500000);
    expect(res.dailySafeMinor).toBe(250000); // ₹2,500/day
    expect(res.status).toBe("healthy");
  });

  it("flags over-budget state", () => {
    const res = calculateSafeToSpend({
      monthlyBudgetMinor: 1000000,
      spentThisMonthMinor: 1200000,
      refDate: new Date(2026, 5, 25),
    });
    expect(res.status).toBe("over");
    expect(res.remainingMinor).toBe(-200000);
  });
});

describe("Subscription Radar & Account Balances & Streaks", () => {
  const baseTxn = (partial: Partial<TransactionRecord>): TransactionRecord => ({
    id: `t-${Math.random()}`,
    type: "expense",
    amountMinor: 64900,
    categoryId: "cat-subs",
    accountId: "acc-bank",
    note: "Netflix",
    date: "2026-05-05",
    tags: [],
    deletedAt: null,
    createdAt: 1,
    updatedAt: 1,
    ...partial,
  });

  it("auto-detects recurring subscriptions across 2 months", () => {
    const txns = [
      baseTxn({ id: "1", date: "2026-04-05", amountMinor: 64900, note: "Netflix" }),
      baseTxn({ id: "2", date: "2026-05-05", amountMinor: 64900, note: "Netflix" }),
    ];
    const subs = detectSubscriptions(txns, new Date(2026, 5, 1));
    expect(subs.length).toBe(1);
    expect(subs[0].merchant).toBe("Netflix");
    expect(subs[0].yearlyCostMinor).toBe(64900 * 12);
    expect(subs[0].nextRenewalDate).toBe("2026-06-05");
  });

  it("computes multi-account balances including transfers", () => {
    const accounts: AccountRecord[] = [
      { id: "a1", name: "Bank", type: "bank", openingBalanceMinor: 100000, currency: "INR", color: "#000", createdAt: 1 },
      { id: "a2", name: "UPI", type: "upi", openingBalanceMinor: 20000, currency: "INR", color: "#000", createdAt: 2 },
    ];
    const txns: TransactionRecord[] = [
      baseTxn({ type: "transfer", accountId: "a1", toAccountId: "a2", amountMinor: 30000 }),
      baseTxn({ type: "expense", accountId: "a2", amountMinor: 5000 }),
    ];
    const balances = computeAccountBalances(accounts, txns);
    expect(balances.get("a1")).toBe(70000);
    expect(balances.get("a2")).toBe(45000);
  });

  it("counts under-budget streaks and no-spend days", () => {
    const ref = new Date(2026, 5, 15);
    const txns = [
      baseTxn({ date: "2026-06-12", amountMinor: 500000 }), // over ₹1,000 limit
      baseTxn({ date: "2026-06-14", amountMinor: 20000 }), // under limit
    ];
    const summary = calculateSpendingStreaks(txns, 100000, ref);
    expect(summary.underBudgetStreak).toBe(3); // June 13, 14, 15
    expect(summary.noSpendDaysThisMonth).toBeGreaterThan(0);
  });
});

describe("Loans/EMI, Split Expenses & Receipt OCR Parser", () => {
  it("calculates loan payoff progress cleanly", () => {
    const loan: LoanRecord = {
      id: "l1",
      name: "Bike Loan",
      lender: "HDFC",
      principalMinor: 10000000,
      paidMinor: 4000000,
      emiMinor: 500000,
      interestRatePct: 9.2,
      dueDayOfMonth: 5,
      tenureMonths: 20,
      paidMonths: 8,
      createdAt: 1,
    };
    const progress = calculateLoanProgress(loan);
    expect(progress.remainingMinor).toBe(6000000);
    expect(progress.pctPaid).toBe(40);
    expect(progress.remainingMonths).toBe(12);
  });

  it("computes net Splitwise-style settlement balances", () => {
    const splits: SplitExpenseRecord[] = [
      {
        id: "s1",
        title: "Dinner",
        totalMinor: 300000,
        paidBy: "You",
        date: "2026-06-10",
        createdAt: 1,
        participants: [
          { name: "You", shareMinor: 100000, settled: true },
          { name: "Rohan", shareMinor: 100000, settled: false },
          { name: "Meera", shareMinor: 100000, settled: true },
        ],
      },
      {
        id: "s2",
        title: "Cab",
        totalMinor: 80000,
        paidBy: "Kabir",
        date: "2026-06-11",
        createdAt: 2,
        participants: [
          { name: "Kabir", shareMinor: 40000, settled: true },
          { name: "You", shareMinor: 40000, settled: false },
        ],
      },
    ];
    const res = calculateSplitBalances(splits);
    expect(res.owedToYouMinor).toBe(100000);
    expect(res.youOweMinor).toBe(40000);
    expect(res.people.find((p) => p.name === "Rohan")?.netMinor).toBe(100000);
    expect(res.people.find((p) => p.name === "Kabir")?.netMinor).toBe(-40000);
  });

  it("extracts merchant and grand total from OCR receipt text", () => {
    const sampleOcr = `
      BLUE TOKAI COFFEE ROASTERS
      TAX INVOICE
      Iced Latte          220.00
      Croissant           180.00
      Subtotal            400.00
      GST 5%               20.00
      Grand Total: Rs. 420.00
      Thank you!
    `;
    const parsed = parseReceiptText(sampleOcr);
    expect(parsed.merchant).toContain("BLUE TOKAI");
    expect(parsed.amountMinor).toBe(42000);
  });
});
