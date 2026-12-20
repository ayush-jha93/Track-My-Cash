import { describe, expect, it } from "vitest";
import { buildBackupPayload, parseBackupJson } from "@/lib/backup";
import {
  buildCsvPreview,
  guessCsvMapping,
  parseCsvDate,
} from "@/lib/csv-importer";
import {
  calculateSpendingStreaks,
  getUpcomingBillsThisMonthMinor,
} from "@/lib/finance-engine";
import {
  DEFAULT_ACCOUNTS,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  type TransactionRecord,
} from "@/lib/db";

describe("A2: Full JSON Backup & Restore validation", () => {
  it("round-trips a full backup payload cleanly", () => {
    const sampleTxn: TransactionRecord = {
      id: "txn-1",
      type: "expense",
      amountMinor: 45000,
      categoryId: "cat-food",
      accountId: "acc-upi",
      note: "Swiggy",
      date: "2026-06-15",
      tags: ["lunch"],
      deletedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
    };

    const payload = buildBackupPayload({
      accounts: DEFAULT_ACCOUNTS,
      categories: DEFAULT_CATEGORIES,
      transactions: [sampleTxn],
      budgets: [],
      goals: [],
      loans: [],
      splits: [],
      settings: DEFAULT_SETTINGS,
    });

    const parsed = parseBackupJson(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.summary.counts.accounts).toBe(DEFAULT_ACCOUNTS.length);
      expect(parsed.summary.counts.transactions).toBe(1);
      expect(parsed.payload.data.transactions[0]).toEqual(sampleTxn);
    }
  });

  it("rejects malformed or wrong-app JSON files", () => {
    expect(parseBackupJson("{not json").ok).toBe(false);
    expect(parseBackupJson(JSON.stringify({ app: "other", data: {} })).ok).toBe(false);
  });
});

describe("A4: Robust CSV import wizard (HDFC, SBI, ICICI fixtures)", () => {
  it("parses Indian bank date formats and rejects invalid dates", () => {
    expect(parseCsvDate("15/06/2026", "dd/MM/yyyy")).toBe("2026-06-15");
    expect(parseCsvDate("05-Jun-26", "dd-MMM-yy")).toBe("2026-06-05");
    expect(parseCsvDate("2026-06-20", "auto")).toBe("2026-06-20");
    expect(parseCsvDate("not-a-date", "auto")).toBeNull();
  });

  it("imports HDFC Debit/Credit statement with duplicate & invalid row detection", () => {
    const headers = ["Date", "Narration", "Withdrawal Amt.", "Deposit Amt."];
    const mapping = guessCsvMapping(headers);
    expect(mapping.dateCol).toBe("Date");
    expect(mapping.noteCol).toBe("Narration");
    expect(mapping.debitCol).toBe("Withdrawal Amt.");
    expect(mapping.creditCol).toBe("Deposit Amt.");

    const existing: TransactionRecord[] = [
      {
        id: "old-1",
        type: "expense",
        amountMinor: 45000,
        categoryId: "cat-food",
        accountId: "acc-bank",
        note: "UPI-SWIGGY",
        date: "2026-06-10",
        tags: [],
        deletedAt: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const rows = [
      { Date: "10/06/2026", Narration: "UPI-SWIGGY", "Withdrawal Amt.": "450.00", "Deposit Amt.": "" },
      { Date: "12/06/2026", Narration: "SALARY CREDIT", "Withdrawal Amt.": "", "Deposit Amt.": "92,000.00" },
      { Date: "bad-date", Narration: "CORRUPT ROW", "Withdrawal Amt.": "100", "Deposit Amt.": "" },
    ];

    const preview = buildCsvPreview({
      rows,
      mapping: { ...mapping, dateFormat: "dd/MM/yyyy" },
      existingTransactions: existing,
      categories: DEFAULT_CATEGORIES,
    });

    expect(preview[0].status).toBe("duplicate");
    expect(preview[1].status).toBe("valid");
    expect(preview[1].type).toBe("income");
    expect(preview[1].amountMinor).toBe(9200000);
    expect(preview[1].date).toBe("2026-06-12");
    expect(preview[2].status).toBe("invalid");
  });

  it("imports SBI DD-MMM-YY statement cleanly", () => {
    const headers = ["Txn Date", "Description", "Debit", "Credit"];
    const mapping = guessCsvMapping(headers);
    const rows = [
      { "Txn Date": "05-Jun-26", Description: "UPI/UBER", Debit: "230.50", Credit: "" },
    ];
    const preview = buildCsvPreview({
      rows,
      mapping: { ...mapping, dateFormat: "dd-MMM-yy" },
      existingTransactions: [],
      categories: DEFAULT_CATEGORIES,
    });
    expect(preview[0].status).toBe("valid");
    expect(preview[0].date).toBe("2026-06-05");
    expect(preview[0].type).toBe("expense");
    expect(preview[0].amountMinor).toBe(23050);
  });
});

describe("A6: Correctness fixes (Streaks & refDate)", () => {
  it("excludes recurring & #fixed bills from penalizing daily spending streaks", () => {
    const ref = new Date(2026, 5, 15);
    const txns: TransactionRecord[] = [
      {
        id: "rent-1",
        type: "expense",
        amountMinor: 1800000, // ₹18,000 rent
        categoryId: "cat-rent",
        accountId: "acc-bank",
        note: "Apartment Rent",
        date: "2026-06-14",
        tags: ["fixed"],
        isRecurring: true,
        deletedAt: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const streaks = calculateSpendingStreaks(txns, 100000, ref);
    // Rent day does NOT break the streak!
    expect(streaks.underBudgetStreak).toBe(63);
  });

  it("respects refDate in getUpcomingBillsThisMonthMinor", () => {
    const txns: TransactionRecord[] = [
      {
        id: "sub-1",
        type: "expense",
        amountMinor: 64900,
        categoryId: "cat-subs",
        accountId: "acc-card",
        note: "Netflix",
        date: "2026-04-20",
        tags: [],
        isRecurring: true,
        deletedAt: null,
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    // Ref date May 10 -> renewal May 20 is upcoming in May!
    const upcomingInMay = getUpcomingBillsThisMonthMinor(txns, new Date(2026, 4, 10));
    expect(upcomingInMay).toBe(64900);
  });
});
