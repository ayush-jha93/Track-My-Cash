"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Database,
  Plus,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MoneyDisplay } from "@/components/money-display";
import { CategoryIcon } from "@/components/category-icon";
import type {
  AccountRecord,
  AppSettingsRecord,
  BudgetRecord,
  CategoryRecord,
  TransactionRecord,
} from "@/lib/db";
import {
  buildCategoryBreakdown,
  buildMonthlyTrend,
  calculateSafeToSpend,
  computeAccountBalances,
  generateSmartInsights,
  getUpcomingBillsThisMonthMinor,
} from "@/lib/finance-engine";
import {
  currentMonthKey,
  formatDisplayDate,
  formatMonthLabel,
  formatShortMonth,
  isInMonth,
  shiftMonthKey,
} from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { convertMinorUnits, type FxRatesSnapshot } from "@/lib/fx";
import { getCopy } from "@/lib/i18n";
import { loadSampleDemoData } from "@/hooks/use-finance-data";
import { cn } from "@/lib/utils";
import type { NavTab } from "@/components/command-palette";

interface DashboardViewProps {
  monthKey: string;
  onMonthChange: (next: string) => void;
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  fxRates: FxRatesSnapshot;
  settings: AppSettingsRecord;
  onQuickAdd: (type?: "expense" | "income") => void;
  onEditTransaction: (txn: TransactionRecord) => void;
  onNavigate: (tab: NavTab) => void;
}

export function DashboardView({
  monthKey,
  onMonthChange,
  accounts,
  categories,
  transactions,
  budgets,
  fxRates,
  settings,
  onQuickAdd,
  onEditTransaction,
  onNavigate,
}: DashboardViewProps) {
  const currency = settings.currency;
  const copy = getCopy(settings.locale);
  const nowMonthKey = currentMonthKey();
  const isCurrentMonth = monthKey === nowMonthKey;
  const isPastMonth = monthKey < nowMonthKey;
  const isPrivacyOn = settings.privacyBlur;

  const accountBalances = useMemo(
    () => computeAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  // B6: Convert each account's native currency balance into the display base currency
  const netWorthMinor = useMemo(
    () =>
      accounts.reduce((sum, acc) => {
        const nativeBal = accountBalances.get(acc.id) ?? acc.openingBalanceMinor;
        return sum + convertMinorUnits(nativeBal, acc.currency, currency, fxRates);
      }, 0),
    [accounts, accountBalances, currency, fxRates]
  );

  const monthStats = useMemo(() => {
    const inMonth = transactions.filter((t) => isInMonth(t.date, monthKey));
    const incomeMinor = inMonth
      .filter((t) => t.type === "income")
      .reduce((s, t) => s + t.amountMinor, 0);
    const expenseMinor = inMonth
      .filter((t) => t.type === "expense")
      .reduce((s, t) => s + t.amountMinor, 0);
    const netMinor = incomeMinor - expenseMinor;
    const savingsRate =
      incomeMinor > 0 ? Math.round(((incomeMinor - expenseMinor) / incomeMinor) * 100) : 0;
    return { incomeMinor, expenseMinor, netMinor, savingsRate, count: inMonth.length };
  }, [transactions, monthKey]);

  const upcomingBillsMinor = useMemo(
    () => (isCurrentMonth ? getUpcomingBillsThisMonthMinor(transactions) : 0),
    [transactions, isCurrentMonth]
  );

  const safeToSpend = useMemo(
    () =>
      calculateSafeToSpend({
        monthlyBudgetMinor: settings.monthlyBudgetMinor,
        spentThisMonthMinor: monthStats.expenseMinor,
        upcomingBillsMinor,
      }),
    [settings.monthlyBudgetMinor, monthStats.expenseMinor, upcomingBillsMinor]
  );

  const trend = useMemo(
    () => buildMonthlyTrend(transactions, monthKey, 6),
    [transactions, monthKey]
  );

  const categoryBreakdown = useMemo(
    () => buildCategoryBreakdown(transactions, categories, monthKey),
    [transactions, categories, monthKey]
  );

  const insights = useMemo(
    () =>
      generateSmartInsights({
        txns: transactions,
        categories,
        budgets,
        monthKey,
        currency,
        roundUpStepMinor: settings.roundUpStepMinor,
      }),
    [transactions, categories, budgets, monthKey, currency, settings.roundUpStepMinor]
  );

  const recentTxns = useMemo(
    () => transactions.filter((t) => isInMonth(t.date, monthKey)).slice(0, 6),
    [transactions, monthKey]
  );

  const budgetUsedPct =
    settings.monthlyBudgetMinor > 0
      ? Math.min(100, Math.round((monthStats.expenseMinor / settings.monthlyBudgetMinor) * 100))
      : 0;

  // Designed Empty State when user has zero transactions
  if (transactions.length === 0) {
    return (
      <div className="space-y-6">
        <div className="surface-card p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6">
          <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Wallet className="size-7" />
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-foreground">
            Your calm ledger awaits
          </h1>
          <p className="mt-3 text-sm sm:text-base text-muted-foreground max-w-md mx-auto leading-relaxed">
            Everything stays private on your device. Add your first expense in 3 seconds, or load
            3 months of sample data to explore Safe-to-Spend, Subscription Radar, and Money Jars.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button onClick={() => onQuickAdd("expense")} className="h-11 px-6 gap-2 w-full sm:w-auto">
              <Plus className="size-4" />
              Add first transaction
            </Button>
            <Button
              variant="outline"
              onClick={() => void loadSampleDemoData()}
              className="h-11 px-6 gap-2 w-full sm:w-auto"
            >
              <Database className="size-4" />
              Explore with sample data
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Row with Month Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Overview
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-foreground">
            {formatMonthLabel(monthKey)}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => onMonthChange(shiftMonthKey(monthKey, -1))}
              aria-label="Previous month"
              className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => onMonthChange(currentMonthKey())}
              className="px-3 text-xs font-medium text-foreground hover:text-primary transition-colors"
            >
              {isCurrentMonth ? "This Month" : formatShortMonth(monthKey)}
            </button>
            <button
              type="button"
              onClick={() => onMonthChange(shiftMonthKey(monthKey, 1))}
              aria-label="Next month"
              className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <Button onClick={() => onQuickAdd("expense")} className="h-10 gap-1.5 px-4">
            <Plus className="size-4" />
            <span className="hidden sm:inline">Quick Add</span>
          </Button>
        </div>
      </div>

      {/* Hero Bento: Safe-to-Spend Today + Key Numbers */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Hero Card: Safe-to-Spend Today (Current Month) or Month Closed / Upcoming Summary */}
        <div className="surface-card p-6 lg:col-span-5 flex flex-col justify-between">
          {isCurrentMonth ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Safe to spend today
                </span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
                    safeToSpend.status === "healthy" && "bg-income/12 text-income",
                    safeToSpend.status === "caution" && "bg-warning/15 text-warning",
                    safeToSpend.status === "over" && "bg-destructive/15 text-destructive"
                  )}
                >
                  {safeToSpend.status === "healthy"
                    ? "On track"
                    : safeToSpend.status === "caution"
                      ? "Tight budget"
                      : "Over budget"}
                </span>
              </div>

              <div className="mt-3">
                <MoneyDisplay
                  minor={Math.max(0, safeToSpend.dailySafeMinor)}
                  currency={currency}
                  hideDecimalsIfWhole
                  className="font-serif text-4xl sm:text-5xl font-normal tracking-tight text-foreground"
                />
                <span className="ml-1.5 text-sm text-muted-foreground">/ day</span>
              </div>

              <p className="mt-2.5 text-sm text-muted-foreground leading-relaxed">
                {safeToSpend.remainingMinor >= 0 ? (
                  <>
                    <MoneyDisplay
                      minor={safeToSpend.remainingMinor}
                      currency={currency}
                      hideDecimalsIfWhole
                      className="font-medium text-foreground"
                    />{" "}
                    left across {safeToSpend.daysLeft} day{safeToSpend.daysLeft === 1 ? "" : "s"}
                    {upcomingBillsMinor > 0 && (
                      <>
                        {" "}
                        after reserving{" "}
                        <MoneyDisplay
                          minor={upcomingBillsMinor}
                          currency={currency}
                          hideDecimalsIfWhole
                          className="font-medium text-foreground"
                        />{" "}
                        for upcoming bills
                      </>
                    )}
                    .
                  </>
                ) : (
                  <>
                    You&apos;ve exceeded this month&apos;s budget by{" "}
                    <MoneyDisplay
                      minor={Math.abs(safeToSpend.remainingMinor)}
                      currency={currency}
                      hideDecimalsIfWhole
                      className="font-medium text-destructive"
                    />
                    .
                  </>
                )}
              </p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {isPastMonth ? "Month closed" : "Upcoming month"}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
                    monthStats.expenseMinor <= settings.monthlyBudgetMinor
                      ? "bg-income/12 text-income"
                      : "bg-destructive/15 text-destructive"
                  )}
                >
                  {isPastMonth
                    ? monthStats.expenseMinor <= settings.monthlyBudgetMinor
                      ? "Within budget"
                      : "Overspent"
                    : "Planned"}
                </span>
              </div>

              <div className="mt-3">
                <MoneyDisplay
                  minor={Math.abs(settings.monthlyBudgetMinor - monthStats.expenseMinor)}
                  currency={currency}
                  hideDecimalsIfWhole
                  className={cn(
                    "font-serif text-4xl sm:text-5xl font-normal tracking-tight",
                    monthStats.expenseMinor <= settings.monthlyBudgetMinor
                      ? "text-income"
                      : "text-destructive"
                  )}
                />
              </div>

              <p className="mt-2.5 text-sm text-muted-foreground leading-relaxed">
                {isPastMonth
                  ? monthStats.expenseMinor <= settings.monthlyBudgetMinor
                    ? `Saved under your monthly budget in ${formatMonthLabel(monthKey)}.`
                    : `Overspent beyond your monthly budget in ${formatMonthLabel(monthKey)}.`
                  : `Planned budget available for ${formatMonthLabel(monthKey)}.`}
              </p>
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-border/70">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
              <span>Monthly budget used</span>
              <span className="money font-medium text-foreground">{budgetUsedPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500",
                  budgetUsedPct >= 100
                    ? "bg-destructive"
                    : budgetUsedPct >= 80
                      ? "bg-warning"
                      : "bg-primary"
                )}
                style={{ width: `${budgetUsedPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 2x2 Key Financial Figures */}
        <div className="grid grid-cols-2 gap-4 lg:col-span-7">
          <div className="surface-card p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium uppercase tracking-wider">{copy.netWorth}</span>
              <Wallet className="size-4" />
            </div>
            <div className="mt-4">
              <MoneyDisplay
                minor={netWorthMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="font-serif text-2xl sm:text-3xl text-foreground"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Across {accounts.length} accounts
              </p>
            </div>
          </div>

          <div className="surface-card p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium uppercase tracking-wider">{copy.income}</span>
              <ArrowDownLeft className="size-4 text-income" />
            </div>
            <div className="mt-4">
              <MoneyDisplay
                minor={monthStats.incomeMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="font-serif text-2xl sm:text-3xl text-income"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Savings rate: <span className="money font-medium text-foreground">{monthStats.savingsRate}%</span>
              </p>
            </div>
          </div>

          <div className="surface-card p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium uppercase tracking-wider">{copy.expenses}</span>
              <ArrowUpRight className="size-4 text-expense" />
            </div>
            <div className="mt-4">
              <MoneyDisplay
                minor={monthStats.expenseMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="font-serif text-2xl sm:text-3xl text-expense"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {monthStats.count} entries this month
              </p>
            </div>
          </div>

          <div className="surface-card p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium uppercase tracking-wider">{copy.netCashflow}</span>
              <TrendingUp className="size-4 text-primary" />
            </div>
            <div className="mt-4">
              <MoneyDisplay
                minor={monthStats.netMinor}
                currency={currency}
                showSign
                hideDecimalsIfWhole
                className={cn(
                  "font-serif text-2xl sm:text-3xl",
                  monthStats.netMinor >= 0 ? "text-foreground" : "text-destructive"
                )}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {monthStats.netMinor >= 0 ? "Surplus saved" : "Net drawdown"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Smart Insights Strip */}
      {insights.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {insights.map((ins) => (
            <div
              key={ins.id}
              className="surface-card px-4 py-3.5 flex items-start gap-3"
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg",
                  ins.tone === "positive" && "bg-income/12 text-income",
                  ins.tone === "warning" && "bg-warning/15 text-warning",
                  ins.tone === "neutral" && "bg-muted text-muted-foreground"
                )}
              >
                <Sparkles className="size-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground leading-snug">{ins.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">{ins.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Charts Row: 6-Month Cashflow + Category Donut */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="surface-card p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-medium text-foreground">6-Month Cashflow</h2>
              <p className="text-xs text-muted-foreground">Income vs expenses over time</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-primary" /> Income
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-expense" /> Expense
              </span>
            </div>
          </div>
          <div className="h-60 w-full money-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} barGap={4}>
                <XAxis
                  dataKey="monthKey"
                  tickFormatter={formatShortMonth}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={48}
                  tickFormatter={(v) =>
                    isPrivacyOn
                      ? "•••"
                      : formatMoney(Number(v) * 100, currency, { compact: true })
                  }
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                  contentStyle={{
                    backgroundColor: "var(--card)",
                    borderColor: "var(--border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                  formatter={(value) =>
                    isPrivacyOn
                      ? "•••"
                      : formatMoney(Number(value ?? 0) * 100, currency, {
                          hideDecimalsIfWhole: true,
                        })
                  }
                  labelFormatter={(label) => formatMonthLabel(String(label))}
                />
                <Bar dataKey="income" name="Income" fill="var(--primary)" radius={[6, 6, 0, 0]} maxBarSize={24} />
                <Bar dataKey="expense" name="Expense" fill="var(--expense)" radius={[6, 6, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card p-5 sm:p-6 lg:col-span-5 flex flex-col">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-medium text-foreground">Top Categories</h2>
              <p className="text-xs text-muted-foreground">Where your money went</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("budgets")}
              className="text-xs font-medium text-primary hover:underline"
            >
              Budgets →
            </button>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-12 text-sm text-muted-foreground">
              No expenses recorded this month.
            </div>
          ) : (
            <div className="flex flex-1 flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
              <div className="h-44 w-44 shrink-0 money-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown.slice(0, 6)}
                      dataKey="amount"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {categoryBreakdown.slice(0, 6).map((entry) => (
                        <Cell key={entry.categoryId} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                      formatter={(value) =>
                        isPrivacyOn
                          ? "•••"
                          : formatMoney(Number(value ?? 0) * 100, currency, {
                              hideDecimalsIfWhole: true,
                            })
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-full space-y-2.5">
                {categoryBreakdown.slice(0, 5).map((item) => (
                  <div key={item.categoryId} className="flex items-center justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate text-foreground">{item.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <MoneyDisplay
                        minor={item.amountMinor}
                        currency={currency}
                        hideDecimalsIfWhole
                        className="text-xs font-medium text-foreground"
                      />
                      <span className="money w-8 text-right text-xs text-muted-foreground">
                        {item.share}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Accounts Strip + Recent Transactions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="surface-card p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-lg font-medium text-foreground">Accounts</h2>
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className="text-xs font-medium text-primary hover:underline"
            >
              Manage →
            </button>
          </div>
          <div className="space-y-3">
            {accounts.map((acc) => {
              const bal = accountBalances.get(acc.id) ?? acc.openingBalanceMinor;
              return (
                <div
                  key={acc.id}
                  className="flex items-center justify-between rounded-xl border border-border/60 bg-background/60 px-3.5 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="size-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: acc.color }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{acc.name}</p>
                      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        {acc.type}
                      </p>
                    </div>
                  </div>
                  <MoneyDisplay
                    minor={bal}
                    currency={acc.currency}
                    hideDecimalsIfWhole
                    className={cn(
                      "text-sm font-semibold",
                      bal < 0 ? "text-destructive" : "text-foreground"
                    )}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="surface-card p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-lg font-medium text-foreground">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate("transactions")}
              className="text-xs font-medium text-primary hover:underline"
            >
              View all →
            </button>
          </div>
          {recentTxns.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No transactions in {formatMonthLabel(monthKey)}.
            </p>
          ) : (
            <div className="divide-y divide-border/60">
              {recentTxns.map((txn) => {
                const cat = categories.find((c) => c.id === txn.categoryId);
                const acc = accounts.find((a) => a.id === txn.accountId);
                return (
                  <button
                    key={txn.id}
                    type="button"
                    onClick={() => onEditTransaction(txn)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-muted/40 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CategoryIcon
                        name={txn.type === "transfer" ? "transfer" : cat?.icon}
                        color={txn.type === "transfer" ? "#2b6cb0" : cat?.color}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {txn.note || cat?.name || "Transaction"}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {cat?.name ?? "Transfer"} · {acc?.name ?? "Account"} ·{" "}
                          {formatDisplayDate(txn.date)}
                        </p>
                      </div>
                    </div>
                    <MoneyDisplay
                      minor={txn.type === "expense" ? -txn.amountMinor : txn.amountMinor}
                      currency={currency}
                      showSign={txn.type === "income"}
                      hideDecimalsIfWhole
                      className={cn(
                        "text-sm font-semibold shrink-0",
                        txn.type === "income"
                          ? "text-income"
                          : txn.type === "transfer"
                            ? "text-muted-foreground"
                            : "text-foreground"
                      )}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
