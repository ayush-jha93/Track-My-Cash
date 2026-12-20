import { z } from "zod";
import {
  db,
  type AccountRecord,
  type AppSettingsRecord,
  type BudgetRecord,
  type CategoryRecord,
  type GoalJarRecord,
  type LoanRecord,
  type RecurringRuleRecord,
  type SplitExpenseRecord,
  type TransactionRecord,
} from "./db";
import { todayYMD } from "./dates";

export const BACKUP_SCHEMA_VERSION = 4;

const accountRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["bank", "cash", "card", "upi", "savings"]),
  openingBalanceMinor: z.number().int(),
  currency: z.enum(["INR", "USD", "EUR", "GBP"]),
  color: z.string(),
  createdAt: z.number(),
});

const categoryRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["income", "expense"]),
  color: z.string(),
  icon: z.string(),
  isDefault: z.boolean().optional(),
  archived: z.boolean().optional(),
});

const transactionRecordSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["income", "expense", "transfer"]),
  amountMinor: z.number().int().nonnegative(),
  categoryId: z.string().min(1),
  accountId: z.string().min(1),
  toAccountId: z.string().optional(),
  note: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tags: z.array(z.string()),
  isRecurring: z.boolean().optional(),
  deletedAt: z.number().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

const budgetRecordSchema = z.object({
  id: z.string().min(1),
  categoryId: z.string().min(1),
  monthKey: z.string().min(1),
  limitMinor: z.number().int().nonnegative(),
  rollover: z.boolean(),
});

const goalJarRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  targetMinor: z.number().int().nonnegative(),
  savedMinor: z.number().int().nonnegative(),
  color: z.string(),
  deadline: z.string().optional(),
  linkedAccountId: z.string().optional(),
  createdAt: z.number(),
});

const recurringRuleRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  type: z.enum(["income", "expense"]),
  amountMinor: z.number().int().nonnegative(),
  categoryId: z.string().min(1),
  accountId: z.string().min(1),
  frequency: z.enum(["weekly", "monthly", "yearly"]),
  dayOfMonth: z.number().int().min(1).max(31).optional(),
  nextDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  autoPost: z.boolean(),
  active: z.boolean(),
  tags: z.array(z.string()),
  createdAt: z.number(),
});

const loanRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  lender: z.string(),
  principalMinor: z.number().int().nonnegative(),
  paidMinor: z.number().int().nonnegative(),
  emiMinor: z.number().int().nonnegative(),
  interestRatePct: z.number().nonnegative(),
  dueDayOfMonth: z.number().int().min(1).max(31),
  tenureMonths: z.number().int().positive(),
  paidMonths: z.number().int().nonnegative(),
  createdAt: z.number(),
});

const splitParticipantSchema = z.object({
  name: z.string().min(1),
  shareMinor: z.number().int().nonnegative(),
  settled: z.boolean(),
});

const splitExpenseRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  totalMinor: z.number().int().nonnegative(),
  paidBy: z.string().min(1),
  participants: z.array(splitParticipantSchema),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  createdAt: z.number(),
});

const settingsRecordSchema = z.object({
  id: z.literal("app"),
  currency: z.enum(["INR", "USD", "EUR", "GBP"]),
  locale: z.enum(["en", "hi"]).optional(),
  privacyBlur: z.boolean(),
  roundUpEnabled: z.boolean(),
  roundUpStepMinor: z.number().int().positive(),
  monthlyBudgetMinor: z.number().int().nonnegative(),
  migratedLegacyV1: z.boolean(),
  lastBackupAt: z.number().nullable().optional(),
});

export const backupPayloadSchema = z.object({
  app: z.literal("track-my-cash"),
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string(),
  data: z.object({
    accounts: z.array(accountRecordSchema),
    categories: z.array(categoryRecordSchema),
    transactions: z.array(transactionRecordSchema),
    budgets: z.array(budgetRecordSchema),
    goals: z.array(goalJarRecordSchema),
    loans: z.array(loanRecordSchema),
    splits: z.array(splitExpenseRecordSchema),
    recurringRules: z.array(recurringRuleRecordSchema).optional(),
    settings: settingsRecordSchema.optional(),
  }),
});

export type BackupPayload = z.infer<typeof backupPayloadSchema>;

export interface BackupSummary {
  exportedAt: string;
  schemaVersion: number;
  counts: {
    accounts: number;
    categories: number;
    transactions: number;
    budgets: number;
    goals: number;
    loans: number;
    splits: number;
  };
}

export function buildBackupPayload(data: {
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  goals: GoalJarRecord[];
  loans: LoanRecord[];
  splits: SplitExpenseRecord[];
  recurringRules?: RecurringRuleRecord[];
  settings?: AppSettingsRecord;
}): BackupPayload {
  return {
    app: "track-my-cash",
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export function parseBackupJson(rawText: string):
  | { ok: true; payload: BackupPayload; summary: BackupSummary }
  | { ok: false; error: string } {
  try {
    const parsedJson = JSON.parse(rawText);
    const result = backupPayloadSchema.safeParse(parsedJson);
    if (!result.success) {
      const first = result.error.issues[0];
      return {
        ok: false,
        error: `Invalid backup file (${first?.path.join(".") || "root"}: ${first?.message ?? "schema mismatch"})`,
      };
    }
    const payload = result.data;
    return {
      ok: true,
      payload,
      summary: {
        exportedAt: payload.exportedAt,
        schemaVersion: payload.schemaVersion,
        counts: {
          accounts: payload.data.accounts.length,
          categories: payload.data.categories.length,
          transactions: payload.data.transactions.length,
          budgets: payload.data.budgets.length,
          goals: payload.data.goals.length,
          loans: payload.data.loans.length,
          splits: payload.data.splits.length,
        },
      },
    };
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }
}

export async function exportFullBackupJson(): Promise<{ filename: string; json: string }> {
  const [accounts, categories, transactions, budgets, goals, loans, splits, recurringRules, settings] =
    await Promise.all([
      db.accounts.toArray(),
      db.categories.toArray(),
      db.transactions.toArray(),
      db.budgets.toArray(),
      db.goals.toArray(),
      db.loans.toArray(),
      db.splits.toArray(),
      db.recurringRules.toArray(),
      db.settings.get("app"),
    ]);

  const now = Date.now();
  if (settings) {
    await db.settings.update("app", { lastBackupAt: now });
  }

  const payload = buildBackupPayload({
    accounts,
    categories,
    transactions,
    budgets,
    goals,
    loans,
    splits,
    recurringRules,
    settings: settings ? { ...settings, lastBackupAt: now } : undefined,
  });

  return {
    filename: `track-my-cash-backup-${todayYMD()}.json`,
    json: JSON.stringify(payload, null, 2),
  };
}

export async function restoreBackupPayload(
  payload: BackupPayload,
  mode: "replace" | "merge"
): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.accounts,
      db.categories,
      db.transactions,
      db.budgets,
      db.goals,
      db.loans,
      db.splits,
      db.recurringRules,
      db.settings,
    ],
    async () => {
      if (mode === "replace") {
        await Promise.all([
          db.accounts.clear(),
          db.categories.clear(),
          db.transactions.clear(),
          db.budgets.clear(),
          db.goals.clear(),
          db.loans.clear(),
          db.splits.clear(),
          db.recurringRules.clear(),
        ]);
      }

      if (payload.data.accounts.length) await db.accounts.bulkPut(payload.data.accounts);
      if (payload.data.categories.length) await db.categories.bulkPut(payload.data.categories);
      if (payload.data.transactions.length) await db.transactions.bulkPut(payload.data.transactions);
      if (payload.data.budgets.length) await db.budgets.bulkPut(payload.data.budgets);
      if (payload.data.goals.length) await db.goals.bulkPut(payload.data.goals);
      if (payload.data.loans.length) await db.loans.bulkPut(payload.data.loans);
      if (payload.data.splits.length) await db.splits.bulkPut(payload.data.splits);
      if (payload.data.recurringRules?.length) {
        await db.recurringRules.bulkPut(payload.data.recurringRules);
      }
      if (payload.data.settings) {
        await db.settings.put({ ...payload.data.settings, id: "app" });
      }
    }
  );
}
