import Dexie, { type Table } from "dexie";
import type { CurrencyCode } from "./money";
import { toMinorUnits } from "./money";
import type { AccountType, TxnType } from "./schemas";
import { todayYMD, toYMD } from "./dates";
import { subDays, subMonths } from "date-fns";

export interface AccountRecord {
  id: string;
  name: string;
  type: AccountType;
  openingBalanceMinor: number;
  currency: CurrencyCode;
  color: string;
  createdAt: number;
}

export interface CategoryRecord {
  id: string;
  name: string;
  type: "income" | "expense";
  color: string;
  icon: string;
  isDefault?: boolean;
  archived?: boolean;
}

export interface TransactionRecord {
  id: string;
  type: TxnType;
  amountMinor: number;
  categoryId: string;
  accountId: string;
  toAccountId?: string;
  note: string;
  date: string; // YYYY-MM-DD local date
  tags: string[];
  isRecurring?: boolean;
  deletedAt?: number | null; // soft-delete for Undo + Trash
  createdAt: number;
  updatedAt: number;
}

export interface BudgetRecord {
  id: string;
  categoryId: string; // "__overall__" or category id
  monthKey: string; // "default" or "YYYY-MM"
  limitMinor: number;
  rollover: boolean;
}

export interface GoalJarRecord {
  id: string;
  name: string;
  targetMinor: number;
  savedMinor: number;
  color: string;
  deadline?: string;
  linkedAccountId?: string;
  createdAt: number;
}

export interface RecurringRuleRecord {
  id: string;
  title: string;
  type: "income" | "expense";
  amountMinor: number;
  categoryId: string;
  accountId: string;
  frequency: "weekly" | "monthly" | "yearly";
  dayOfMonth?: number;
  nextDate: string; // YYYY-MM-DD
  autoPost: boolean;
  active: boolean;
  tags: string[];
  createdAt: number;
}

export interface LoanRecord {
  id: string;
  name: string;
  lender: string;
  principalMinor: number;
  paidMinor: number;
  emiMinor: number;
  interestRatePct: number;
  dueDayOfMonth: number;
  tenureMonths: number;
  paidMonths: number;
  createdAt: number;
}

export interface SplitParticipant {
  name: string;
  shareMinor: number;
  settled: boolean;
}

export interface SplitExpenseRecord {
  id: string;
  title: string;
  totalMinor: number;
  paidBy: string; // "You" or friend's name
  participants: SplitParticipant[];
  date: string;
  createdAt: number;
}

export interface AppSettingsRecord {
  id: "app";
  currency: CurrencyCode;
  locale?: "en" | "hi";
  privacyBlur: boolean;
  roundUpEnabled: boolean;
  roundUpStepMinor: number;
  monthlyBudgetMinor: number;
  migratedLegacyV1: boolean;
  lastBackupAt?: number | null;
}

export class TrackMyCashDB extends Dexie {
  accounts!: Table<AccountRecord, string>;
  categories!: Table<CategoryRecord, string>;
  transactions!: Table<TransactionRecord, string>;
  budgets!: Table<BudgetRecord, string>;
  goals!: Table<GoalJarRecord, string>;
  loans!: Table<LoanRecord, string>;
  splits!: Table<SplitExpenseRecord, string>;
  recurringRules!: Table<RecurringRuleRecord, string>;
  settings!: Table<AppSettingsRecord, string>;

  constructor() {
    super("TrackMyCashDB");
    this.version(1).stores({
      accounts: "id, name, type",
      categories: "id, name, type",
      transactions: "id, type, date, categoryId, accountId, deletedAt, createdAt",
      budgets: "id, categoryId, monthKey",
      goals: "id, name, createdAt",
      settings: "id",
    });
    this.version(2).stores({
      accounts: "id, name, type, createdAt",
    });
    this.version(3).stores({
      loans: "id, name, createdAt",
      splits: "id, date, createdAt",
    });
    this.version(4).stores({
      recurringRules: "id, nextDate, active, createdAt",
    });
  }
}

export const db = new TrackMyCashDB();

export const DEFAULT_ACCOUNTS: AccountRecord[] = [
  {
    id: "acc-bank",
    name: "HDFC Salary",
    type: "bank",
    openingBalanceMinor: 12500000, // ₹1,25,000
    currency: "INR",
    color: "#14533c",
    createdAt: 1,
  },
  {
    id: "acc-upi",
    name: "UPI Wallet",
    type: "upi",
    openingBalanceMinor: 1200000, // ₹12,000
    currency: "INR",
    color: "#2b6cb0",
    createdAt: 2,
  },
  {
    id: "acc-card",
    name: "Credit Card",
    type: "card",
    openingBalanceMinor: 0,
    currency: "INR",
    color: "#c2410c",
    createdAt: 3,
  },
  {
    id: "acc-cash",
    name: "Cash in Hand",
    type: "cash",
    openingBalanceMinor: 350000, // ₹3,500
    currency: "INR",
    color: "#b45309",
    createdAt: 4,
  },
  {
    id: "acc-savings",
    name: "Goal Savings Vault",
    type: "savings",
    openingBalanceMinor: 2500000, // ₹25,000
    currency: "INR",
    color: "#0f766e",
    createdAt: 5,
  },
];

export const DEFAULT_CATEGORIES: CategoryRecord[] = [
  // Expense
  { id: "cat-food", name: "Food & Dining", type: "expense", color: "#c2410c", icon: "utensils", isDefault: true },
  { id: "cat-rent", name: "Housing & Rent", type: "expense", color: "#14533c", icon: "home", isDefault: true },
  { id: "cat-transport", name: "Transport", type: "expense", color: "#2b6cb0", icon: "car", isDefault: true },
  { id: "cat-subs", name: "Subscriptions", type: "expense", color: "#6b5b95", icon: "repeat", isDefault: true },
  { id: "cat-shopping", name: "Shopping", type: "expense", color: "#b45309", icon: "shopping-bag", isDefault: true },
  { id: "cat-bills", name: "Bills & Utilities", type: "expense", color: "#0f766e", icon: "zap", isDefault: true },
  { id: "cat-health", name: "Health", type: "expense", color: "#be3a26", icon: "heart-pulse", isDefault: true },
  { id: "cat-ent", name: "Entertainment", type: "expense", color: "#7c3aed", icon: "film", isDefault: true },
  { id: "cat-other-exp", name: "Other", type: "expense", color: "#6e6960", icon: "tag", isDefault: true },
  // Income
  { id: "cat-salary", name: "Salary", type: "income", color: "#157a4e", icon: "briefcase", isDefault: true },
  { id: "cat-freelance", name: "Freelance", type: "income", color: "#0d9488", icon: "laptop", isDefault: true },
  { id: "cat-invest", name: "Investments", type: "income", color: "#2563eb", icon: "trending-up", isDefault: true },
  { id: "cat-other-inc", name: "Other Income", type: "income", color: "#65a30d", icon: "coins", isDefault: true },
];

export const TRANSFER_CATEGORY_ID = "cat-transfer";

export const DEFAULT_SETTINGS: AppSettingsRecord = {
  id: "app",
  currency: "INR",
  locale: "en",
  privacyBlur: false,
  roundUpEnabled: true,
  roundUpStepMinor: 10000, // ₹100
  monthlyBudgetMinor: 5000000, // ₹50,000
  migratedLegacyV1: false,
  lastBackupAt: null,
};

const LEGACY_STORAGE_KEY = "tmc-next-finance-v1";

let initPromise: Promise<{ migratedCount: number }> | null = null;

/**
 * Ensures default accounts, categories, settings exist,
 * and seamlessly migrates any legacy `tmc-next-finance-v1` localStorage data.
 */
export function initializeDatabase(): Promise<{ migratedCount: number }> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    let migratedCount = 0;

    const accCount = await db.accounts.count();
    if (accCount === 0) {
      await db.accounts.bulkPut(DEFAULT_ACCOUNTS);
    }

    const catCount = await db.categories.count();
    if (catCount === 0) {
      await db.categories.bulkPut(DEFAULT_CATEGORIES);
    }

    let settings = await db.settings.get("app");
    if (!settings) {
      settings = { ...DEFAULT_SETTINGS };
      await db.settings.put(settings);
    }

    // Migrate legacy v1 localStorage data if present and not yet migrated
    if (typeof window !== "undefined" && !settings.migratedLegacyV1) {
      const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as {
            transactions?: Array<{
              id: string;
              type: "income" | "expense";
              category: string;
              amount: number;
              note?: string;
              date: string;
            }>;
            monthlyBudget?: string;
          };

          const allCats = await db.categories.toArray();
          const legacyTxns = parsed.transactions ?? [];
          if (legacyTxns.length > 0) {
            const mapped: TransactionRecord[] = legacyTxns.map((t, idx) => {
              const matchedCat =
                allCats.find(
                  (c) =>
                    c.type === t.type &&
                    c.name.toLowerCase().includes(t.category.toLowerCase())
                ) ??
                allCats.find((c) => c.id === (t.type === "income" ? "cat-other-inc" : "cat-other-exp"))!;

              return {
                id: t.id || `legacy-${Date.now()}-${idx}`,
                type: t.type,
                amountMinor: toMinorUnits(t.amount),
                categoryId: matchedCat.id,
                accountId: "acc-bank",
                note: t.note ?? "",
                date: /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : todayYMD(),
                tags: ["migrated"],
                deletedAt: null,
                createdAt: Date.now() - idx * 1000,
                updatedAt: Date.now(),
              };
            });
            await db.transactions.bulkPut(mapped);
            migratedCount = mapped.length;
          }

          const legacyBudget = Number(parsed.monthlyBudget);
          const budgetMinor =
            Number.isFinite(legacyBudget) && legacyBudget > 0
              ? toMinorUnits(legacyBudget)
              : settings.monthlyBudgetMinor;

          await db.settings.put({
            ...settings,
            monthlyBudgetMinor: budgetMinor,
            migratedLegacyV1: true,
          });
        } catch {
          await db.settings.update("app", { migratedLegacyV1: true });
        }
      } else {
        await db.settings.update("app", { migratedLegacyV1: true });
      }
    }

    return { migratedCount };
  })();
  return initPromise;
}

/**
 * Seeds realistic 3-month sample financial data (with subscriptions, jars, budgets)
 * so the user can experience every feature immediately.
 */
export async function seedSampleData(): Promise<void> {
  const now = new Date();
  const txns: TransactionRecord[] = [];
  let seq = 1;

  const push = (
    date: Date,
    type: TxnType,
    amountINR: number,
    categoryId: string,
    accountId: string,
    note: string,
    tags: string[] = [],
    isRecurring = false
  ) => {
    txns.push({
      id: `demo-txn-${seq++}`,
      type,
      amountMinor: toMinorUnits(amountINR),
      categoryId,
      accountId,
      note,
      date: toYMD(date),
      tags,
      isRecurring,
      deletedAt: null,
      createdAt: date.getTime(),
      updatedAt: date.getTime(),
    });
  };

  // 3 months of realistic recurring + variable cashflow
  for (let m = 2; m >= 0; m--) {
    const base = subMonths(now, m);
    const y = base.getFullYear();
    const mo = base.getMonth();
    const safeDay = (d: number) => {
      const candidate = new Date(y, mo, Math.min(d, 28));
      return candidate > now ? now : candidate;
    };

    push(safeDay(1), "income", 92000, "cat-salary", "acc-bank", "Monthly Salary", ["work"], true);
    push(safeDay(2), "expense", 18000, "cat-rent", "acc-bank", "Apartment Rent", ["home"], true);
    push(safeDay(5), "expense", 649, "cat-subs", "acc-card", "Netflix", ["streaming"], true);
    push(safeDay(8), "expense", 119, "cat-subs", "acc-upi", "Spotify Premium", ["music"], true);
    push(safeDay(10), "expense", 999, "cat-bills", "acc-upi", "Airtel Fiber Broadband", ["home"], true);
    push(safeDay(12), "expense", 1650, "cat-subs", "acc-card", "ChatGPT Plus", ["tools"], true);

    if (m > 0) {
      push(safeDay(6), "expense", 2450, "cat-food", "acc-upi", "Blinkit Groceries", ["groceries"]);
      push(safeDay(11), "expense", 890, "cat-transport", "acc-upi", "Uber Airport Ride", ["travel"]);
      push(safeDay(15), "income", 18500, "cat-freelance", "acc-bank", "UI Audit Freelance", ["side-project"]);
      push(safeDay(16), "expense", 3200, "cat-shopping", "acc-card", "Uniqlo Linen Shirt", ["wardrobe"]);
      push(safeDay(19), "expense", 1420, "cat-food", "acc-card", "Dinner at Burma Burma", ["dining"]);
      push(safeDay(22), "expense", 650, "cat-health", "acc-upi", "Apollo Pharmacy", ["health"]);
      push(safeDay(25), "expense", 1840, "cat-bills", "acc-bank", "Electricity Bill", ["home"]);
    }
  }

  // Recent current-month entries so dashboard & heatmap look alive
  push(subDays(now, 0), "expense", 187, "cat-food", "acc-upi", "Blue Tokai Coffee", ["coffee"]);
  push(subDays(now, 1), "expense", 460, "cat-food", "acc-upi", "Swiggy Lunch Bowl", ["office"]);
  push(subDays(now, 1), "expense", 230, "cat-transport", "acc-upi", "Uber to Indiranagar", ["commute"]);
  push(subDays(now, 3), "expense", 1280, "cat-food", "acc-card", "Zepto Weekly Groceries", ["groceries"]);
  push(subDays(now, 4), "income", 14000, "cat-freelance", "acc-bank", "Design System Sprint", ["freelance"]);
  push(subDays(now, 6), "expense", 840, "cat-ent", "acc-card", "BookMyShow IMAX Tickets", ["weekend"]);
  push(subDays(now, 9), "expense", 2150, "cat-shopping", "acc-card", "Amazon Desk Lamp", ["workspace"]);

  await db.transactions.bulkPut(txns);

  const sampleBudgets: BudgetRecord[] = [
    { id: "demo-b-food", categoryId: "cat-food", monthKey: "default", limitMinor: toMinorUnits(8000), rollover: true },
    { id: "demo-b-transport", categoryId: "cat-transport", monthKey: "default", limitMinor: toMinorUnits(3500), rollover: false },
    { id: "demo-b-shopping", categoryId: "cat-shopping", monthKey: "default", limitMinor: toMinorUnits(6000), rollover: false },
    { id: "demo-b-subs", categoryId: "cat-subs", monthKey: "default", limitMinor: toMinorUnits(3000), rollover: false },
  ];
  await db.budgets.bulkPut(sampleBudgets);

  const sampleJars: GoalJarRecord[] = [
    {
      id: "demo-jar-emergency",
      name: "Emergency Fund",
      targetMinor: toMinorUnits(250000),
      savedMinor: toMinorUnits(162500),
      color: "#14533c",
      deadline: "2027-06-01",
      createdAt: 1001,
    },
    {
      id: "demo-jar-japan",
      name: "Kyoto Autumn Trip",
      targetMinor: toMinorUnits(180000),
      savedMinor: toMinorUnits(74000),
      color: "#c2410c",
      deadline: "2027-10-15",
      createdAt: 1002,
    },
    {
      id: "demo-jar-macbook",
      name: "New Studio Setup",
      targetMinor: toMinorUnits(95000),
      savedMinor: toMinorUnits(58000),
      color: "#2b6cb0",
      deadline: "2027-03-01",
      createdAt: 1003,
    },
  ];
  await db.goals.bulkPut(sampleJars);

  const sampleLoans: LoanRecord[] = [
    {
      id: "demo-loan-bike",
      name: "Royal Enfield Hunter 350",
      lender: "HDFC Two-Wheeler Loan",
      principalMinor: toMinorUnits(180000),
      paidMinor: toMinorUnits(72000),
      emiMinor: toMinorUnits(6000),
      interestRatePct: 9.2,
      dueDayOfMonth: 7,
      tenureMonths: 36,
      paidMonths: 12,
      createdAt: 1001,
    },
    {
      id: "demo-loan-laptop",
      name: "MacBook Pro No-Cost EMI",
      lender: "ICICI Credit Card",
      principalMinor: toMinorUnits(120000),
      paidMinor: toMinorUnits(80000),
      emiMinor: toMinorUnits(20000),
      interestRatePct: 0,
      dueDayOfMonth: 15,
      tenureMonths: 6,
      paidMonths: 4,
      createdAt: 1002,
    },
  ];
  await db.loans.bulkPut(sampleLoans);

  const sampleSplits: SplitExpenseRecord[] = [
    {
      id: "demo-split-goa",
      title: "Goa Villa Booking",
      totalMinor: toMinorUnits(18000),
      paidBy: "You",
      participants: [
        { name: "You", shareMinor: toMinorUnits(6000), settled: true },
        { name: "Rohan", shareMinor: toMinorUnits(6000), settled: false },
        { name: "Meera", shareMinor: toMinorUnits(6000), settled: true },
      ],
      date: toYMD(subDays(now, 5)),
      createdAt: 1001,
    },
    {
      id: "demo-split-dinner",
      title: "Friday Team Dinner",
      totalMinor: toMinorUnits(3600),
      paidBy: "You",
      participants: [
        { name: "You", shareMinor: toMinorUnits(1200), settled: true },
        { name: "Kabir", shareMinor: toMinorUnits(1200), settled: false },
        { name: "Ananya", shareMinor: toMinorUnits(1200), settled: false },
      ],
      date: toYMD(subDays(now, 2)),
      createdAt: 1002,
    },
  ];
  await db.splits.bulkPut(sampleSplits);

  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const sampleRules: RecurringRuleRecord[] = [
    {
      id: "demo-rule-rent",
      title: "Apartment Rent",
      type: "expense",
      amountMinor: toMinorUnits(18000),
      categoryId: "cat-rent",
      accountId: "acc-bank",
      frequency: "monthly",
      dayOfMonth: 2,
      nextDate: toYMD(new Date(nextMonthStart.getFullYear(), nextMonthStart.getMonth(), 2)),
      autoPost: true,
      active: true,
      tags: ["fixed", "home"],
      createdAt: 1001,
    },
    {
      id: "demo-rule-netflix",
      title: "Netflix",
      type: "expense",
      amountMinor: toMinorUnits(649),
      categoryId: "cat-subs",
      accountId: "acc-card",
      frequency: "monthly",
      dayOfMonth: 5,
      nextDate: toYMD(new Date(nextMonthStart.getFullYear(), nextMonthStart.getMonth(), 5)),
      autoPost: false,
      active: true,
      tags: ["streaming"],
      createdAt: 1002,
    },
  ];
  await db.recurringRules.bulkPut(sampleRules);
}

/**
 * Removes all sample/demo records (id starting with "demo-") without touching user entries.
 */
export async function clearSampleData(): Promise<number> {
  let removed = 0;
  await db.transaction(
    "rw",
    [db.transactions, db.budgets, db.goals, db.loans, db.splits, db.recurringRules],
    async () => {
      const demoTxns = await db.transactions.filter((t) => t.id.startsWith("demo-")).toArray();
      const demoBudgets = await db.budgets.filter((b) => b.id.startsWith("demo-")).toArray();
      const demoGoals = await db.goals.filter((g) => g.id.startsWith("demo-")).toArray();
      const demoLoans = await db.loans.filter((l) => l.id.startsWith("demo-")).toArray();
      const demoSplits = await db.splits.filter((s) => s.id.startsWith("demo-")).toArray();
      const demoRules = await db.recurringRules.filter((r) => r.id.startsWith("demo-")).toArray();

      await Promise.all([
        db.transactions.bulkDelete(demoTxns.map((x) => x.id)),
        db.budgets.bulkDelete(demoBudgets.map((x) => x.id)),
        db.goals.bulkDelete(demoGoals.map((x) => x.id)),
        db.loans.bulkDelete(demoLoans.map((x) => x.id)),
        db.splits.bulkDelete(demoSplits.map((x) => x.id)),
        db.recurringRules.bulkDelete(demoRules.map((x) => x.id)),
      ]);
      removed =
        demoTxns.length +
        demoBudgets.length +
        demoGoals.length +
        demoLoans.length +
        demoSplits.length +
        demoRules.length;
    }
  );
  return removed;
}
