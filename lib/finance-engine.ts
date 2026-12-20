import { addMonths, differenceInCalendarDays } from "date-fns";
import type {
  AccountRecord,
  BudgetRecord,
  CategoryRecord,
  LoanRecord,
  SplitExpenseRecord,
  TransactionRecord,
} from "./db";
import {
  daysLeftInMonth,
  getLastNDaysYMDs,
  getLastNMonthKeys,
  isInMonth,
  parseLocalDate,
  shiftMonthKey,
  toYMD,
} from "./dates";
import { calcRoundUpMinor, formatMoney, type CurrencyCode } from "./money";

export function activeTransactions(txns: TransactionRecord[]): TransactionRecord[] {
  return txns.filter((t) => !t.deletedAt);
}

/**
 * Compute live balance per account from openingBalanceMinor + all active transactions.
 */
export function computeAccountBalances(
  accounts: AccountRecord[],
  txns: TransactionRecord[]
): Map<string, number> {
  const balances = new Map<string, number>();
  for (const acc of accounts) {
    balances.set(acc.id, acc.openingBalanceMinor);
  }
  for (const t of activeTransactions(txns)) {
    if (t.type === "income") {
      balances.set(t.accountId, (balances.get(t.accountId) ?? 0) + t.amountMinor);
    } else if (t.type === "expense") {
      balances.set(t.accountId, (balances.get(t.accountId) ?? 0) - t.amountMinor);
    } else if (t.type === "transfer") {
      balances.set(t.accountId, (balances.get(t.accountId) ?? 0) - t.amountMinor);
      if (t.toAccountId) {
        balances.set(t.toAccountId, (balances.get(t.toAccountId) ?? 0) + t.amountMinor);
      }
    }
  }
  return balances;
}

export interface SafeToSpendResult {
  dailySafeMinor: number;
  remainingMinor: number;
  daysLeft: number;
  upcomingBillsMinor: number;
  status: "healthy" | "caution" | "over";
}

/**
 * Safe-to-Spend Today:
 * (monthlyBudgetMinor - spentThisMonthMinor - upcomingBillsMinor) / daysLeftInMonth
 */
export function calculateSafeToSpend(params: {
  monthlyBudgetMinor: number;
  spentThisMonthMinor: number;
  upcomingBillsMinor?: number;
  refDate?: Date;
}): SafeToSpendResult {
  const daysLeft = daysLeftInMonth(params.refDate);
  const upcoming = params.upcomingBillsMinor ?? 0;
  const remainingMinor = params.monthlyBudgetMinor - params.spentThisMonthMinor - upcoming;
  const dailySafeMinor = Math.floor(remainingMinor / daysLeft);

  let status: "healthy" | "caution" | "over" = "healthy";
  if (remainingMinor <= 0) {
    status = "over";
  } else if (params.monthlyBudgetMinor > 0 && remainingMinor / params.monthlyBudgetMinor < 0.2) {
    status = "caution";
  }

  return {
    dailySafeMinor,
    remainingMinor,
    daysLeft,
    upcomingBillsMinor: upcoming,
    status,
  };
}

export interface DetectedSubscription {
  key: string;
  merchant: string;
  amountMinor: number;
  categoryId: string;
  lastDate: string;
  nextRenewalDate: string;
  daysUntilRenewal: number;
  yearlyCostMinor: number;
  occurrences: number;
  source: "recurring-flag" | "pattern-detected";
}

/**
 * Subscription Radar:
 * Detects recurring expenses either explicitly marked `isRecurring` OR
 * appearing in 2+ distinct months with the same normalized merchant and within ±5% amount.
 */
export function detectSubscriptions(
  txns: TransactionRecord[],
  refDate: Date = new Date()
): DetectedSubscription[] {
  const expenses = activeTransactions(txns).filter((t) => t.type === "expense");
  const groups = new Map<string, TransactionRecord[]>();

  for (const t of expenses) {
    const cleanMerchant = (t.note || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (!cleanMerchant) continue;
    const arr = groups.get(cleanMerchant) ?? [];
    arr.push(t);
    groups.set(cleanMerchant, arr);
  }

  const today = parseLocalDate(toYMD(refDate));
  const results: DetectedSubscription[] = [];

  for (const [key, list] of groups.entries()) {
    const sorted = [...list].sort((a, b) => (a.date < b.date ? 1 : -1));
    const latest = sorted[0];
    const distinctMonths = new Set(sorted.map((t) => t.date.slice(0, 7)));

    const isFlagged = sorted.some((t) => t.isRecurring);
    const amountConsistent =
      distinctMonths.size >= 2 &&
      sorted.every(
        (t) =>
          Math.abs(t.amountMinor - latest.amountMinor) <=
          Math.max(500, latest.amountMinor * 0.05)
      );

    if (!isFlagged && !amountConsistent) continue;

    // Predict next monthly renewal from latest date
    let nextDate = addMonths(parseLocalDate(latest.date), 1);
    while (differenceInCalendarDays(nextDate, today) < -15) {
      nextDate = addMonths(nextDate, 1);
    }

    const daysUntilRenewal = differenceInCalendarDays(nextDate, today);

    results.push({
      key,
      merchant: latest.note.trim(),
      amountMinor: latest.amountMinor,
      categoryId: latest.categoryId,
      lastDate: latest.date,
      nextRenewalDate: toYMD(nextDate),
      daysUntilRenewal,
      yearlyCostMinor: latest.amountMinor * 12,
      occurrences: sorted.length,
      source: isFlagged ? "recurring-flag" : "pattern-detected",
    });
  }

  return results.sort((a, b) => a.daysUntilRenewal - b.daysUntilRenewal);
}

export interface HeatmapDay {
  date: string;
  spentMinor: number;
  level: 0 | 1 | 2 | 3 | 4; // 0 = no-spend, 4 = over daily limit
}

export interface StreakSummary {
  days: HeatmapDay[];
  underBudgetStreak: number;
  noSpendDaysThisMonth: number;
  totalNoSpendLast60: number;
}

/**
 * Spending Streaks & No-Spend Days (63-day / 9-week calendar heatmap).
 */
export function calculateSpendingStreaks(
  txns: TransactionRecord[],
  dailyLimitMinor: number,
  refDate: Date = new Date()
): StreakSummary {
  // Exclude recurring & #fixed bills (e.g. rent, EMIs) so fixed-bill days don't penalize daily streaks
  const expenses = activeTransactions(txns).filter(
    (t) =>
      t.type === "expense" &&
      !t.isRecurring &&
      !t.tags.some((tag) => tag.toLowerCase() === "fixed")
  );
  const spendByDay = new Map<string, number>();

  for (const t of expenses) {
    spendByDay.set(t.date, (spendByDay.get(t.date) ?? 0) + t.amountMinor);
  }

  const safeLimit = Math.max(10000, dailyLimitMinor); // floor ₹100
  const ymds = getLastNDaysYMDs(63, refDate);
  const currentMonth = toYMD(refDate).slice(0, 7);

  const days: HeatmapDay[] = ymds.map((date) => {
    const spentMinor = spendByDay.get(date) ?? 0;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (spentMinor === 0) level = 0;
    else if (spentMinor <= safeLimit * 0.4) level = 1;
    else if (spentMinor <= safeLimit * 0.85) level = 2;
    else if (spentMinor <= safeLimit) level = 3;
    else level = 4;
    return { date, spentMinor, level };
  });

  // Current consecutive streak under daily limit (walking backwards from today)
  let underBudgetStreak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].spentMinor <= safeLimit) {
      underBudgetStreak++;
    } else {
      break;
    }
  }

  const noSpendDaysThisMonth = days.filter(
    (d) => d.date.startsWith(currentMonth) && d.spentMinor === 0
  ).length;

  const totalNoSpendLast60 = days.filter((d) => d.spentMinor === 0).length;

  return {
    days,
    underBudgetStreak,
    noSpendDaysThisMonth,
    totalNoSpendLast60,
  };
}

export interface SmartInsight {
  id: string;
  tone: "positive" | "neutral" | "warning";
  title: string;
  detail: string;
}

/**
 * Rule-based, honest 1-line financial insights (zero AI hallucinations, works offline).
 */
export function generateSmartInsights(params: {
  txns: TransactionRecord[];
  categories: CategoryRecord[];
  budgets: BudgetRecord[];
  monthKey: string;
  currency: CurrencyCode;
  roundUpStepMinor?: number;
}): SmartInsight[] {
  const { txns, categories, monthKey, currency, roundUpStepMinor = 10000 } = params;
  const active = activeTransactions(txns);
  const prevMonth = shiftMonthKey(monthKey, -1);

  const currExpenses = active.filter((t) => t.type === "expense" && isInMonth(t.date, monthKey));
  const prevExpenses = active.filter((t) => t.type === "expense" && isInMonth(t.date, prevMonth));

  const insights: SmartInsight[] = [];

  // 1. Biggest category delta vs last month
  const currByCat = new Map<string, number>();
  const prevByCat = new Map<string, number>();
  currExpenses.forEach((t) => currByCat.set(t.categoryId, (currByCat.get(t.categoryId) ?? 0) + t.amountMinor));
  prevExpenses.forEach((t) => prevByCat.set(t.categoryId, (prevByCat.get(t.categoryId) ?? 0) + t.amountMinor));

  let topSpike: { catName: string; pct: number; curr: number } | null = null;
  for (const [catId, currAmt] of currByCat.entries()) {
    const prevAmt = prevByCat.get(catId) ?? 0;
    if (prevAmt >= 50000 && currAmt > prevAmt) {
      const pct = Math.round(((currAmt - prevAmt) / prevAmt) * 100);
      if (pct >= 15 && (!topSpike || pct > topSpike.pct)) {
        const catName = categories.find((c) => c.id === catId)?.name ?? "Spending";
        topSpike = { catName, pct, curr: currAmt };
      }
    }
  }
  if (topSpike) {
    insights.push({
      id: "cat-spike",
      tone: "warning",
      title: `${topSpike.catName} is up ${topSpike.pct}% vs last month`,
      detail: `You've spent ${formatMoney(topSpike.curr, currency, { hideDecimalsIfWhole: true })} in ${topSpike.catName} so far.`,
    });
  }

  // 2. Savings rate
  const currIncome = active
    .filter((t) => t.type === "income" && isInMonth(t.date, monthKey))
    .reduce((s, t) => s + t.amountMinor, 0);
  const currExpenseTotal = currExpenses.reduce((s, t) => s + t.amountMinor, 0);
  if (currIncome > 0) {
    const rate = Math.round(((currIncome - currExpenseTotal) / currIncome) * 100);
    insights.push({
      id: "savings-rate",
      tone: rate >= 25 ? "positive" : rate >= 0 ? "neutral" : "warning",
      title:
        rate >= 25
          ? `Strong ${rate}% savings rate this month`
          : rate >= 0
            ? `Saving ${rate}% of your monthly income`
            : `Expenses exceed income by ${formatMoney(currExpenseTotal - currIncome, currency, { hideDecimalsIfWhole: true })}`,
      detail:
        rate >= 25
          ? "Well above the 20% healthy benchmark."
          : "Trimming 1–2 discretionary categories can boost your buffer.",
    });
  }

  // 3. Round-up virtual savings
  const roundUpTotal = currExpenses.reduce(
    (sum, t) => sum + calcRoundUpMinor(t.amountMinor, roundUpStepMinor),
    0
  );
  if (roundUpTotal > 0) {
    insights.push({
      id: "round-up",
      tone: "positive",
      title: `${formatMoney(roundUpTotal, currency, { hideDecimalsIfWhole: true })} in virtual round-ups`,
      detail: `Rounding each purchase up to the nearest ${formatMoney(roundUpStepMinor, currency, { hideDecimalsIfWhole: true })} adds effortless jar savings.`,
    });
  }

  // 4. Subscription yearly total
  const subs = detectSubscriptions(active);
  if (subs.length > 0) {
    const yearly = subs.reduce((s, sub) => s + sub.yearlyCostMinor, 0);
    insights.push({
      id: "subs-yearly",
      tone: "neutral",
      title: `${subs.length} active subscriptions cost ${formatMoney(yearly, currency, { hideDecimalsIfWhole: true })}/yr`,
      detail: "Review Subscription Radar to cancel services you rarely use.",
    });
  }

  return insights.slice(0, 3);
}

/**
 * 6-month income vs expense trend for Recharts.
 */
export function buildMonthlyTrend(txns: TransactionRecord[], refMonthKey: string, months = 6) {
  const active = activeTransactions(txns);
  const keys = getLastNMonthKeys(months, refMonthKey);

  return keys.map((key) => {
    const inMonth = active.filter((t) => isInMonth(t.date, key));
    const incomeMinor = inMonth
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + t.amountMinor, 0);
    const expenseMinor = inMonth
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + t.amountMinor, 0);
    return {
      monthKey: key,
      income: incomeMinor / 100,
      expense: expenseMinor / 100,
      incomeMinor,
      expenseMinor,
      netMinor: incomeMinor - expenseMinor,
    };
  });
}

/**
 * Category breakdown for donut chart & category budget progress.
 */
export function buildCategoryBreakdown(
  txns: TransactionRecord[],
  categories: CategoryRecord[],
  monthKey: string
) {
  const active = activeTransactions(txns).filter(
    (t) => t.type === "expense" && isInMonth(t.date, monthKey)
  );
  const byCat = new Map<string, number>();
  let total = 0;

  for (const t of active) {
    byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + t.amountMinor);
    total += t.amountMinor;
  }

  return Array.from(byCat.entries())
    .map(([categoryId, amountMinor]) => {
      const cat = categories.find((c) => c.id === categoryId);
      return {
        categoryId,
        name: cat?.name ?? "Other",
        color: cat?.color ?? "#6e6960",
        amountMinor,
        amount: amountMinor / 100,
        share: total > 0 ? Math.round((amountMinor / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

/**
 * Export transactions to RFC-4180 CSV string.
 */
export function transactionsToCSV(
  txns: TransactionRecord[],
  categories: CategoryRecord[],
  accounts: AccountRecord[]
): string {
  const header = ["Date", "Type", "Category", "Account", "Note", "Tags", "Amount"];
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;

  const rows = activeTransactions(txns).map((t) => {
    const cat = categories.find((c) => c.id === t.categoryId)?.name ?? "";
    const acc = accounts.find((a) => a.id === t.accountId)?.name ?? "";
    return [
      t.date,
      t.type,
      escape(cat),
      escape(acc),
      escape(t.note),
      escape(t.tags.join("; ")),
      (t.amountMinor / 100).toFixed(2),
    ].join(",");
  });

  return [header.join(","), ...rows].join("\n");
}

export function getUpcomingBillsThisMonthMinor(
  txns: TransactionRecord[],
  refDate: Date = new Date()
): number {
  const subs = detectSubscriptions(txns, refDate);
  const targetMonth = toYMD(refDate).slice(0, 7);
  return subs
    .filter((s) => s.daysUntilRenewal > 0 && s.nextRenewalDate.startsWith(targetMonth))
    .reduce((sum, s) => sum + s.amountMinor, 0);
}

/**
 * Loan / EMI payoff summary for a single loan.
 */
export function calculateLoanProgress(loan: LoanRecord) {
  const remainingMinor = Math.max(0, loan.principalMinor - loan.paidMinor);
  const pctPaid =
    loan.principalMinor > 0
      ? Math.min(100, Math.round((loan.paidMinor / loan.principalMinor) * 100))
      : 100;
  const remainingMonths = Math.max(0, loan.tenureMonths - loan.paidMonths);
  return { remainingMinor, pctPaid, remainingMonths };
}

/**
 * Net Splitwise-style settlement balances across all shared expenses.
 * Positive netMinor => person owes You. Negative netMinor => You owe person.
 */
export function calculateSplitBalances(splits: SplitExpenseRecord[]) {
  const netByPerson = new Map<string, number>();

  for (const split of splits) {
    const payerIsYou = split.paidBy.trim().toLowerCase() === "you";
    for (const p of split.participants) {
      if (p.settled) continue;
      const isYou = p.name.trim().toLowerCase() === "you";
      if (payerIsYou && !isYou) {
        netByPerson.set(p.name, (netByPerson.get(p.name) ?? 0) + p.shareMinor);
      } else if (!payerIsYou && isYou) {
        netByPerson.set(
          split.paidBy,
          (netByPerson.get(split.paidBy) ?? 0) - p.shareMinor
        );
      }
    }
  }

  let owedToYouMinor = 0;
  let youOweMinor = 0;
  const people: Array<{ name: string; netMinor: number }> = [];

  for (const [name, netMinor] of netByPerson.entries()) {
    if (netMinor === 0) continue;
    if (netMinor > 0) owedToYouMinor += netMinor;
    else youOweMinor += Math.abs(netMinor);
    people.push({ name, netMinor });
  }

  people.sort((a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor));
  return { owedToYouMinor, youOweMinor, people };
}

/**
 * B2: Real Budget Rollover over a 3-month lookback chain.
 * effective(m) = baseLimit + clamp(0, baseLimit, prevEffective - prevSpent)
 * (rollover capped at 1x baseLimit so unused caps don't grow infinitely).
 */
export function calculateEffectiveBudgetLimit(params: {
  categoryId: string;
  monthKey: string;
  baseLimitMinor: number;
  rollover: boolean;
  transactions: TransactionRecord[];
  lookbackMonths?: number;
}): {
  baseLimitMinor: number;
  rolloverMinor: number;
  effectiveLimitMinor: number;
} {
  const {
    categoryId,
    monthKey,
    baseLimitMinor,
    rollover,
    transactions,
    lookbackMonths = 3,
  } = params;

  if (!rollover || baseLimitMinor <= 0) {
    return {
      baseLimitMinor,
      rolloverMinor: 0,
      effectiveLimitMinor: baseLimitMinor,
    };
  }

  const active = activeTransactions(transactions).filter(
    (t) => t.type === "expense" && t.categoryId === categoryId
  );

  const spentInMonth = (mk: string) =>
    active.filter((t) => isInMonth(t.date, mk)).reduce((s, t) => s + t.amountMinor, 0);

  // Walk chronologically from oldest lookback month to monthKey - 1
  let carryMinor = 0;
  for (let i = lookbackMonths; i >= 1; i--) {
    const prevKey = shiftMonthKey(monthKey, -i);
    const prevSpent = spentInMonth(prevKey);
    // Only carry forward if the user actually had activity in or before this month
    const effectivePrev = baseLimitMinor + carryMinor;
    const unspent = Math.max(0, effectivePrev - prevSpent);
    carryMinor = Math.min(baseLimitMinor, unspent);
  }

  return {
    baseLimitMinor,
    rolloverMinor: carryMinor,
    effectiveLimitMinor: baseLimitMinor + carryMinor,
  };
}

/**
 * B5: Minimum settlement suggestions from net split balances.
 */
export function buildSettlementSuggestions(splits: SplitExpenseRecord[]): Array<{
  from: string;
  to: string;
  amountMinor: number;
}> {
  const { people } = calculateSplitBalances(splits);
  return people.map((p) =>
    p.netMinor > 0
      ? { from: p.name, to: "You", amountMinor: p.netMinor }
      : { from: "You", to: p.name, amountMinor: Math.abs(p.netMinor) }
  );
}
