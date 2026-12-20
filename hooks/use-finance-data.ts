"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import {
  clearSampleData,
  db,
  DEFAULT_SETTINGS,
  initializeDatabase,
  seedSampleData,
  TRANSFER_CATEGORY_ID,
  type AccountRecord,
  type AppSettingsRecord,
  type BudgetRecord,
  type CategoryRecord,
  type GoalJarRecord,
  type LoanRecord,
  type RecurringRuleRecord,
  type SplitExpenseRecord,
  type TransactionRecord,
} from "@/lib/db";
import { todayYMD } from "@/lib/dates";
import { formatMoney, toMinorUnits, type CurrencyCode } from "@/lib/money";
import { advanceRecurringDate, collectDueOccurrences } from "@/lib/recurring-engine";
import { getNextEmiBreakdown } from "@/lib/amortization";
import { fetchLiveFxRates, getCachedFxRates, type FxRatesSnapshot } from "@/lib/fx";

export function useFinanceData() {
  const [ready, setReady] = useState(false);

  const accounts = useLiveQuery(() => db.accounts.orderBy("createdAt").toArray(), []) ?? [];
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const allTransactions =
    useLiveQuery(() => db.transactions.orderBy("date").reverse().toArray(), []) ?? [];
  const budgets = useLiveQuery(() => db.budgets.toArray(), []) ?? [];
  const goals = useLiveQuery(() => db.goals.orderBy("createdAt").toArray(), []) ?? [];
  const loans = useLiveQuery(() => db.loans.orderBy("createdAt").toArray(), []) ?? [];
  const splits = useLiveQuery(() => db.splits.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const recurringRules =
    useLiveQuery(() => db.recurringRules.orderBy("nextDate").toArray(), []) ?? [];
  const settings = useLiveQuery(() => db.settings.get("app"), []) ?? DEFAULT_SETTINGS;

  const [fxRates, setFxRates] = useState<FxRatesSnapshot>(() =>
    getCachedFxRates(DEFAULT_SETTINGS.currency)
  );

  useEffect(() => {
    let active = true;
    initializeDatabase().then(async ({ migratedCount }) => {
      if (!active) return;
      const autoPosted = await materializeAutoRecurringRules();
      setReady(true);
      if (migratedCount > 0) {
        toast.success(`Migrated ${migratedCount} transactions from your previous storage.`);
      }
      if (autoPosted > 0) {
        toast.success(`Auto-posted ${autoPosted} recurring transaction(s).`);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchLiveFxRates(settings.currency).then((snap) => {
      if (active) setFxRates(snap);
    });
    return () => {
      active = false;
    };
  }, [settings.currency]);

  const transactions = allTransactions.filter((t) => !t.deletedAt);
  const trashedTransactions = allTransactions.filter((t) => Boolean(t.deletedAt));

  return {
    ready,
    accounts,
    categories,
    transactions,
    trashedTransactions,
    budgets,
    goals,
    loans,
    splits,
    recurringRules,
    fxRates,
    settings,
  };
}

/**
 * B1: Auto-posts due recurring rules where `autoPost === true`.
 * Deterministic IDs guarantee idempotency across reloads.
 */
export async function materializeAutoRecurringRules(refYMD: string = todayYMD()): Promise<number> {
  const rules = await db.recurringRules.toArray();
  let posted = 0;

  for (const rule of rules) {
    if (!rule.active || !rule.autoPost) continue;
    const { occurrences, nextDateAfter } = collectDueOccurrences(rule, refYMD);
    if (occurrences.length === 0) continue;

    const now = Date.now();
    await db.transaction("rw", [db.transactions, db.recurringRules], async () => {
      for (const occ of occurrences) {
        const exists = await db.transactions.get(occ.txnId);
        if (!exists) {
          await db.transactions.put({
            ...occ.transaction,
            createdAt: now,
            updatedAt: now,
          });
          posted++;
        }
      }
      await db.recurringRules.update(rule.id, { nextDate: nextDateAfter });
    });
  }
  return posted;
}

export async function upsertRecurringRule(
  input: Omit<RecurringRuleRecord, "id" | "createdAt"> & { id?: string }
) {
  const id = input.id ?? `rule-${Date.now()}`;
  const existing = input.id ? await db.recurringRules.get(input.id) : null;
  await db.recurringRules.put({
    ...input,
    id,
    createdAt: existing?.createdAt ?? Date.now(),
  });
  toast.success(existing ? "Recurring rule updated" : "Recurring rule created");
}

export async function confirmRecurringRuleDue(ruleId: string) {
  const rule = await db.recurringRules.get(ruleId);
  if (!rule) return;
  const txnId = `rec-${rule.id}-${rule.nextDate}`;
  const now = Date.now();
  const nextDate = advanceRecurringDate(rule.nextDate, rule.frequency, rule.dayOfMonth);
  await db.transaction("rw", [db.transactions, db.recurringRules], async () => {
    await db.transactions.put({
      id: txnId,
      type: rule.type,
      amountMinor: rule.amountMinor,
      categoryId: rule.categoryId,
      accountId: rule.accountId,
      note: rule.title,
      date: rule.nextDate,
      tags: Array.from(new Set([...rule.tags, "recurring"])),
      isRecurring: true,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    await db.recurringRules.update(rule.id, { nextDate });
  });
  toast.success(`Logged "${rule.title}"`, {
    action: {
      label: "Undo",
      onClick: () => {
        void db.transactions.delete(txnId);
        void db.recurringRules.update(rule.id, { nextDate: rule.nextDate });
      },
    },
  });
}

export async function skipRecurringRuleDue(ruleId: string) {
  const rule = await db.recurringRules.get(ruleId);
  if (!rule) return;
  const nextDate = advanceRecurringDate(rule.nextDate, rule.frequency, rule.dayOfMonth);
  await db.recurringRules.update(rule.id, { nextDate });
  toast(`Skipped "${rule.title}" for ${rule.nextDate}`);
}

export async function deleteRecurringRule(ruleId: string) {
  const rule = await db.recurringRules.get(ruleId);
  if (!rule) return;
  await db.recurringRules.delete(ruleId);
  toast(`Deleted rule "${rule.title}"`, {
    action: {
      label: "Undo",
      onClick: () => {
        void db.recurringRules.put(rule);
      },
    },
  });
}

export async function addTransaction(
  input: Omit<TransactionRecord, "id" | "createdAt" | "updatedAt" | "deletedAt">
) {
  const now = Date.now();
  const id = `txn-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const record: TransactionRecord = {
    ...input,
    id,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await db.transactions.put(record);
  toast.success("Transaction saved", {
    description: record.note || "Added to ledger",
    action: {
      label: "Undo",
      onClick: () => {
        void db.transactions.delete(id);
      },
    },
  });
  return record;
}

export async function updateTransaction(
  id: string,
  patch: Partial<Omit<TransactionRecord, "id" | "createdAt">>
) {
  const previous = await db.transactions.get(id);
  if (!previous) return;
  await db.transactions.update(id, {
    ...patch,
    updatedAt: Date.now(),
  });
  toast.success("Transaction updated", {
    action: {
      label: "Undo",
      onClick: () => {
        void db.transactions.put(previous);
      },
    },
  });
}

export async function softDeleteTransaction(id: string) {
  const existing = await db.transactions.get(id);
  if (!existing) return;
  await db.transactions.update(id, { deletedAt: Date.now() });
  toast("Moved to Trash", {
    description: existing.note || "Transaction removed",
    duration: 8000,
    action: {
      label: "Undo",
      onClick: () => {
        void db.transactions.update(id, { deletedAt: null });
      },
    },
  });
}

export async function restoreTransaction(id: string) {
  await db.transactions.update(id, { deletedAt: null });
  toast.success("Restored from Trash");
}

export async function purgeTransaction(id: string) {
  await db.transactions.delete(id);
  toast("Permanently deleted");
}

export async function emptyTrash() {
  const trashed = await db.transactions.filter((t) => Boolean(t.deletedAt)).toArray();
  await db.transactions.bulkDelete(trashed.map((t) => t.id));
  toast.success(`Emptied ${trashed.length} item(s) from Trash`);
}

export async function upsertAccount(
  input: Omit<AccountRecord, "id" | "createdAt"> & { id?: string }
) {
  const id = input.id ?? `acc-${Date.now()}`;
  const existing = input.id ? await db.accounts.get(input.id) : null;
  await db.accounts.put({
    ...input,
    id,
    createdAt: existing?.createdAt ?? Date.now(),
  });
  toast.success(existing ? "Account updated" : "Account created");
}

export async function addCustomCategory(
  input: Omit<CategoryRecord, "id" | "isDefault">
) {
  const id = `cat-custom-${Date.now()}`;
  await db.categories.put({ ...input, id, isDefault: false });
  toast.success(`Category "${input.name}" added`);
  return id;
}

export async function upsertBudget(
  categoryId: string,
  limitMajor: number,
  rollover = false
) {
  const id = `budget-${categoryId}`;
  const limitMinor = toMinorUnits(limitMajor);
  if (limitMinor <= 0) {
    await db.budgets.delete(id);
    toast("Category budget removed");
    return;
  }
  const record: BudgetRecord = {
    id,
    categoryId,
    monthKey: "default",
    limitMinor,
    rollover,
  };
  await db.budgets.put(record);
  toast.success("Budget saved");
}

export async function upsertGoalJar(
  input: Omit<GoalJarRecord, "id" | "createdAt"> & { id?: string }
) {
  const id = input.id ?? `jar-${Date.now()}`;
  const existing = input.id ? await db.goals.get(input.id) : null;
  await db.goals.put({
    ...input,
    id,
    createdAt: existing?.createdAt ?? Date.now(),
  });
  toast.success(existing ? "Money Jar updated" : "Money Jar created");
}

export async function contributeToJar(
  id: string,
  deltaMinor: number,
  sourceAccountId?: string
) {
  const jar = await db.goals.get(id);
  if (!jar) return;
  const nextSaved = Math.max(0, jar.savedMinor + deltaMinor);

  // B3: Back jar deposit with a real account-to-account transfer when linked to a savings account
  const targetAccountId = jar.linkedAccountId;
  let createdTransferId: string | null = null;

  await db.transaction("rw", [db.goals, db.transactions], async () => {
    await db.goals.update(id, { savedMinor: nextSaved });
    if (
      deltaMinor > 0 &&
      sourceAccountId &&
      targetAccountId &&
      sourceAccountId !== targetAccountId
    ) {
      createdTransferId = `jar-xfer-${Date.now()}`;
      const now = Date.now();
      await db.transactions.put({
        id: createdTransferId,
        type: "transfer",
        amountMinor: deltaMinor,
        categoryId: TRANSFER_CATEGORY_ID,
        accountId: sourceAccountId,
        toAccountId: targetAccountId,
        note: `Jar deposit: ${jar.name}`,
        date: todayYMD(),
        tags: ["jar"],
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  toast.success(
    createdTransferId
      ? `Transferred into ${jar.name}`
      : deltaMinor >= 0
        ? `Added to ${jar.name}`
        : `Withdrawn from ${jar.name}`,
    {
      action: {
        label: "Undo",
        onClick: () => {
          void db.goals.update(id, { savedMinor: jar.savedMinor });
          if (createdTransferId) {
            void db.transactions.delete(createdTransferId);
          }
        },
      },
    }
  );
}

export async function deleteGoalJar(id: string) {
  const jar = await db.goals.get(id);
  if (!jar) return;
  await db.goals.delete(id);
  toast(`Deleted "${jar.name}"`, {
    action: {
      label: "Undo",
      onClick: () => {
        void db.goals.put(jar);
      },
    },
  });
}

export async function updateSettings(patch: Partial<Omit<AppSettingsRecord, "id">>) {
  const current = (await db.settings.get("app")) ?? DEFAULT_SETTINGS;
  await db.settings.put({ ...current, ...patch, id: "app" });
}

export async function loadSampleDemoData() {
  await seedSampleData();
  toast.success("Loaded 3 months of sample financial data (idempotent)");
}

export async function removeSampleDemoData() {
  const count = await clearSampleData();
  toast.success(
    count > 0 ? `Removed ${count} sample record(s)` : "No sample records found"
  );
}

export async function deleteAccountWithReassign(
  accountId: string,
  targetAccountId: string
) {
  await db.transaction("rw", [db.accounts, db.transactions], async () => {
    const affected = await db.transactions
      .filter((t) => t.accountId === accountId || t.toAccountId === accountId)
      .toArray();
    for (const t of affected) {
      await db.transactions.update(t.id, {
        accountId: t.accountId === accountId ? targetAccountId : t.accountId,
        toAccountId: t.toAccountId === accountId ? targetAccountId : t.toAccountId,
      });
    }
    await db.accounts.delete(accountId);
  });
  toast.success("Account deleted and transactions reassigned");
}

export async function updateCategory(
  id: string,
  patch: Partial<Pick<CategoryRecord, "name" | "color" | "archived">>
) {
  await db.categories.update(id, patch);
  toast.success("Category updated");
}

export async function deleteCategoryWithReassign(
  categoryId: string,
  targetCategoryId: string
) {
  await db.transaction("rw", [db.categories, db.transactions, db.budgets], async () => {
    const affectedTxns = await db.transactions
      .where("categoryId")
      .equals(categoryId)
      .toArray();
    for (const t of affectedTxns) {
      await db.transactions.update(t.id, { categoryId: targetCategoryId });
    }
    const affectedBudgets = await db.budgets
      .where("categoryId")
      .equals(categoryId)
      .toArray();
    await db.budgets.bulkDelete(affectedBudgets.map((b) => b.id));
    await db.categories.delete(categoryId);
  });
  toast.success("Category deleted and transactions reassigned");
}

export async function setCurrency(currency: CurrencyCode) {
  await updateSettings({ currency });
  toast.success(`Display currency set to ${currency}`);
}

export async function upsertLoan(
  input: Omit<LoanRecord, "id" | "createdAt"> & { id?: string }
) {
  const id = input.id ?? `loan-${Date.now()}`;
  const existing = input.id ? await db.loans.get(input.id) : null;
  await db.loans.put({
    ...input,
    id,
    createdAt: existing?.createdAt ?? Date.now(),
  });
  toast.success(existing ? "Loan updated" : "Loan / EMI added");
}

export async function recordEmiPayment(loanId: string, accountId: string) {
  const loan = await db.loans.get(loanId);
  if (!loan) return;

  // B4: Split EMI into exact interest & principal using reducing-balance amortization
  const breakdown = getNextEmiBreakdown(loan);
  const settings = (await db.settings.get("app")) ?? DEFAULT_SETTINGS;

  const prevLoan = { ...loan };
  const nextPaidMinor = Math.min(loan.principalMinor, loan.paidMinor + breakdown.principalMinor);
  const nextPaidMonths = Math.min(loan.tenureMonths, loan.paidMonths + 1);
  await db.loans.update(loanId, {
    paidMinor: nextPaidMinor,
    paidMonths: nextPaidMonths,
  });

  const txnId = `emi-${Date.now()}`;
  const splitNote =
    breakdown.interestMinor > 0
      ? `${loan.name} EMI (Principal ${formatMoney(breakdown.principalMinor, settings.currency, { hideDecimalsIfWhole: true })} + Interest ${formatMoney(breakdown.interestMinor, settings.currency, { hideDecimalsIfWhole: true })})`
      : `${loan.name} EMI`;

  await db.transactions.put({
    id: txnId,
    type: "expense",
    amountMinor: breakdown.totalMinor || loan.emiMinor,
    categoryId: "cat-bills",
    accountId,
    note: splitNote,
    date: todayYMD(),
    tags: ["emi", "fixed"],
    isRecurring: true,
    deletedAt: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  toast.success(`Recorded EMI for ${loan.name}`, {
    description:
      breakdown.interestMinor > 0
        ? `Principal reduced by ${formatMoney(breakdown.principalMinor, settings.currency, { hideDecimalsIfWhole: true })}`
        : undefined,
    action: {
      label: "Undo",
      onClick: () => {
        void db.loans.put(prevLoan);
        void db.transactions.delete(txnId);
      },
    },
  });
}

export async function deleteLoan(id: string) {
  const loan = await db.loans.get(id);
  if (!loan) return;
  await db.loans.delete(id);
  toast(`Deleted "${loan.name}"`, {
    action: {
      label: "Undo",
      onClick: () => {
        void db.loans.put(loan);
      },
    },
  });
}

export async function addSplitExpense(
  input: Omit<SplitExpenseRecord, "id" | "createdAt">,
  recordInAccountId?: string
) {
  const id = `split-${Date.now()}`;
  const now = Date.now();
  await db.transaction("rw", [db.splits, db.transactions], async () => {
    await db.splits.put({
      ...input,
      id,
      createdAt: now,
    });
    // B5: Link bill paid by "You" directly to the ledger
    if (recordInAccountId && input.paidBy.trim().toLowerCase() === "you") {
      await db.transactions.put({
        id: `split-txn-${id}`,
        type: "expense",
        amountMinor: input.totalMinor,
        categoryId: "cat-other-exp",
        accountId: recordInAccountId,
        note: `Split bill: ${input.title}`,
        date: input.date,
        tags: ["split"],
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  });
  toast.success(
    recordInAccountId
      ? `Added split "${input.title}" & logged in ledger`
      : `Added split "${input.title}"`
  );
}

export async function toggleSplitParticipantSettled(
  splitId: string,
  participantIndex: number,
  settlementAccountId?: string
) {
  const split = await db.splits.get(splitId);
  if (!split) return;
  const nextParticipants = split.participants.map((p, idx) =>
    idx === participantIndex ? { ...p, settled: !p.settled } : p
  );
  const target = nextParticipants[participantIndex];
  const settleTxnId = `split-settle-${splitId}-${participantIndex}`;

  await db.transaction("rw", [db.splits, db.transactions], async () => {
    await db.splits.update(splitId, { participants: nextParticipants });
    const payerIsYou = split.paidBy.trim().toLowerCase() === "you";
    const targetIsYou = target.name.trim().toLowerCase() === "you";

    if (settlementAccountId && target.settled && payerIsYou && !targetIsYou) {
      const now = Date.now();
      await db.transactions.put({
        id: settleTxnId,
        type: "income",
        amountMinor: target.shareMinor,
        categoryId: "cat-other-inc",
        accountId: settlementAccountId,
        note: `Split settlement from ${target.name} (${split.title})`,
        date: todayYMD(),
        tags: ["split-settlement"],
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    } else if (!target.settled) {
      await db.transactions.delete(settleTxnId);
    }
  });

  toast.success(
    target.settled
      ? `${target.name} marked settled${settlementAccountId ? " & logged in ledger" : ""}`
      : `${target.name} marked unsettled`
  );
}

export async function deleteSplitExpense(id: string) {
  const split = await db.splits.get(id);
  if (!split) return;
  await db.splits.delete(id);
  toast(`Deleted split "${split.title}"`, {
    action: {
      label: "Undo",
      onClick: () => {
        void db.splits.put(split);
      },
    },
  });
}
