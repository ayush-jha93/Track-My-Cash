"use client";

import { useMemo, useRef, useState } from "react";
import {
  Calendar,
  Check,
  Download,
  Flame,
  Plus,
  Radar,
  RefreshCw,
  Repeat,
  SkipForward,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toPng } from "html-to-image";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ModalShell } from "@/components/modal-shell";
import { MoneyDisplay } from "@/components/money-display";
import { CategoryIcon } from "@/components/category-icon";
import type {
  AccountRecord,
  AppSettingsRecord,
  CategoryRecord,
  RecurringRuleRecord,
  TransactionRecord,
} from "@/lib/db";
import {
  buildCategoryBreakdown,
  calculateSpendingStreaks,
  detectSubscriptions,
} from "@/lib/finance-engine";
import { formatMonthLabel, isInMonth, todayYMD } from "@/lib/dates";
import { toMinorUnits } from "@/lib/money";
import {
  addTransaction,
  confirmRecurringRuleDue,
  deleteRecurringRule,
  skipRecurringRuleDue,
  upsertRecurringRule,
} from "@/hooks/use-finance-data";
import { cn } from "@/lib/utils";

interface RadarAndStreaksViewProps {
  monthKey: string;
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  recurringRules: RecurringRuleRecord[];
  settings: AppSettingsRecord;
}

export function RadarAndStreaksView({
  monthKey,
  accounts,
  categories,
  transactions,
  recurringRules,
  settings,
}: RadarAndStreaksViewProps) {
  const currency = settings.currency;
  const storyRef = useRef<HTMLDivElement>(null);
  const [exportingPng, setExportingPng] = useState(false);

  // B1: New Recurring Rule modal state
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleTitle, setRuleTitle] = useState("");
  const [ruleType, setRuleType] = useState<"expense" | "income">("expense");
  const [ruleAmount, setRuleAmount] = useState("");
  const [ruleCategoryId, setRuleCategoryId] = useState("cat-subs");
  const [ruleAccountId, setRuleAccountId] = useState(accounts[0]?.id ?? "acc-bank");
  const [ruleFreq, setRuleFreq] = useState<"monthly" | "weekly" | "yearly">("monthly");
  const [ruleNextDate, setRuleNextDate] = useState(todayYMD());
  const [ruleAutoPost, setRuleAutoPost] = useState(true);

  const dueToConfirm = useMemo(() => {
    const today = todayYMD();
    return recurringRules.filter((r) => r.active && !r.autoPost && r.nextDate <= today);
  }, [recurringRules]);

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = toMinorUnits(ruleAmount);
    if (!ruleTitle.trim() || amountMinor <= 0) return;
    const dayOfMonth = Number(ruleNextDate.slice(8, 10)) || 1;
    await upsertRecurringRule({
      title: ruleTitle.trim(),
      type: ruleType,
      amountMinor,
      categoryId: ruleCategoryId,
      accountId: ruleAccountId || accounts[0]?.id || "acc-bank",
      frequency: ruleFreq,
      dayOfMonth,
      nextDate: ruleNextDate,
      autoPost: ruleAutoPost,
      active: true,
      tags: ["fixed"],
    });
    setRuleTitle("");
    setRuleAmount("");
    setRuleModalOpen(false);
  }

  async function handleExportStoryPng() {
    if (!storyRef.current) return;
    setExportingPng(true);
    try {
      const dataUrl = await toPng(storyRef.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `track-my-cash-story-${monthKey}.png`;
      a.click();
      toast.success("Downloaded Monthly Story PNG");
    } catch {
      toast.error("Could not export story image");
    } finally {
      setExportingPng(false);
    }
  }

  const subscriptions = useMemo(() => detectSubscriptions(transactions), [transactions]);
  const monthlySubTotal = useMemo(
    () => subscriptions.reduce((s, sub) => s + sub.amountMinor, 0),
    [subscriptions]
  );
  const yearlySubTotal = monthlySubTotal * 12;

  const dailyBudgetLimit = Math.floor(settings.monthlyBudgetMinor / 30);
  const streaks = useMemo(
    () => calculateSpendingStreaks(transactions, dailyBudgetLimit),
    [transactions, dailyBudgetLimit]
  );

  // Monthly Story (Wrapped-style editorial recap)
  const monthlyStory = useMemo(() => {
    const inMonth = transactions.filter((t) => isInMonth(t.date, monthKey));
    const income = inMonth.filter((t) => t.type === "income").reduce((s, t) => s + t.amountMinor, 0);
    const expense = inMonth.filter((t) => t.type === "expense").reduce((s, t) => s + t.amountMinor, 0);
    const topCat = buildCategoryBreakdown(transactions, categories, monthKey)[0] ?? null;

    const byDay = new Map<string, number>();
    inMonth
      .filter((t) => t.type === "expense")
      .forEach((t) => byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amountMinor));

    let biggestDay: { date: string; amountMinor: number } | null = null;
    for (const [date, amountMinor] of byDay.entries()) {
      if (!biggestDay || amountMinor > biggestDay.amountMinor) {
        biggestDay = { date, amountMinor };
      }
    }

    return { income, expense, saved: income - expense, topCat, biggestDay };
  }, [transactions, categories, monthKey]);

  async function recordRenewalNow(sub: ReturnType<typeof detectSubscriptions>[number]) {
    await addTransaction({
      type: "expense",
      amountMinor: sub.amountMinor,
      categoryId: sub.categoryId,
      accountId: accounts[0]?.id ?? "acc-bank",
      note: sub.merchant,
      date: todayYMD(),
      tags: ["subscription"],
      isRecurring: true,
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Habits & Recurring
          </p>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">
            Subscription Radar & Streaks
          </h1>
        </div>
        <Button onClick={() => setRuleModalOpen(true)} className="h-9 gap-1.5 w-fit">
          <Plus className="size-4" /> New Recurring Rule
        </Button>
      </div>

      {/* B1: Due to Confirm Inbox (manual recurring rules) */}
      {dueToConfirm.length > 0 && (
        <div className="surface-card p-5 border-warning/40 bg-warning/[0.04] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-medium text-foreground">
              Due to Confirm ({dueToConfirm.length})
            </h2>
            <span className="text-xs text-muted-foreground">
              Confirm to post into your ledger
            </span>
          </div>
          <div className="divide-y divide-border/60">
            {dueToConfirm.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
              >
                <div>
                  <p className="font-medium text-foreground">{r.title}</p>
                  <p className="text-xs text-muted-foreground">
                    Due {r.nextDate} · {r.frequency}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <MoneyDisplay
                    minor={r.amountMinor}
                    currency={currency}
                    hideDecimalsIfWhole
                    className="font-semibold"
                  />
                  <Button
                    size="sm"
                    onClick={() => void confirmRecurringRuleDue(r.id)}
                    className="h-8 gap-1 text-xs"
                  >
                    <Check className="size-3" /> Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void skipRecurringRuleDue(r.id)}
                    className="h-8 gap-1 text-xs"
                  >
                    <SkipForward className="size-3" /> Skip
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* B1: Active Recurring Rules Schedule */}
      {recurringRules.length > 0 && (
        <div className="surface-card p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-serif text-xl font-medium text-foreground flex items-center gap-2">
                <Repeat className="size-4 text-primary" />
                Scheduled Recurring Rules
              </h2>
              <p className="text-xs text-muted-foreground">
                Auto-post rules materialize automatically on open; manual rules appear in your Due inbox.
              </p>
            </div>
          </div>
          <div className="divide-y divide-border/60">
            {recurringRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium text-foreground">{rule.title}</p>
                    <Badge variant="secondary" className="text-[10px]">
                      {rule.autoPost ? "Auto-post" : "Confirm"}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {rule.frequency}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Next run: {rule.nextDate}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <MoneyDisplay
                    minor={rule.type === "expense" ? -rule.amountMinor : rule.amountMinor}
                    currency={currency}
                    showSign={rule.type === "income"}
                    hideDecimalsIfWhole
                    className="font-semibold"
                  />
                  <button
                    type="button"
                    aria-label={`Delete rule ${rule.title}`}
                    onClick={() => void deleteRecurringRule(rule.id)}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subscription Radar */}
      <div className="surface-card p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-5">
          <div>
            <h2 className="font-serif text-xl font-medium text-foreground flex items-center gap-2">
              <Radar className="size-4 text-primary" />
              Subscription Radar
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Auto-detected from recurring flags and repeated monthly charges.
            </p>
          </div>
          <div className="flex items-center gap-4 text-right">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Monthly</p>
              <MoneyDisplay
                minor={monthlySubTotal}
                currency={currency}
                hideDecimalsIfWhole
                className="font-serif text-xl text-foreground"
              />
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Yearly Burn</p>
              <MoneyDisplay
                minor={yearlySubTotal}
                currency={currency}
                hideDecimalsIfWhole
                className="font-serif text-xl text-expense"
              />
            </div>
          </div>
        </div>

        {subscriptions.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No recurring subscriptions detected yet. Mark any bill as Recurring when adding it.
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {subscriptions.map((sub) => {
              const cat = categories.find((c) => c.id === sub.categoryId);
              const urgent = sub.daysUntilRenewal >= 0 && sub.daysUntilRenewal <= 5;

              return (
                <div
                  key={sub.key}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon name={cat?.icon ?? "repeat"} color={cat?.color} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {sub.merchant}
                        </p>
                        <Badge
                          variant="secondary"
                          className={cn(
                            "text-[11px]",
                            urgent
                              ? "bg-warning/15 text-warning"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          {sub.daysUntilRenewal === 0
                            ? "Renews today"
                            : sub.daysUntilRenewal > 0
                              ? `In ${sub.daysUntilRenewal}d`
                              : `${Math.abs(sub.daysUntilRenewal)}d ago`}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Next: {sub.nextRenewalDate} ·{" "}
                        <MoneyDisplay
                          minor={sub.yearlyCostMinor}
                          currency={currency}
                          hideDecimalsIfWhole
                        />
                        /yr
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <MoneyDisplay
                      minor={sub.amountMinor}
                      currency={currency}
                      hideDecimalsIfWhole
                      className="text-sm font-semibold text-foreground"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void recordRenewalNow(sub)}
                      className="h-8 gap-1 text-xs"
                    >
                      <RefreshCw className="size-3" /> Log now
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Spending Streaks & Calendar Heatmap */}
      <div className="surface-card p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-5">
          <div>
            <h2 className="font-serif text-xl font-medium text-foreground flex items-center gap-2">
              <Flame className="size-4 text-expense" />
              Spending Streaks & No-Spend Days
            </h2>
            <p className="text-xs text-muted-foreground">
              Last 9 weeks of daily spend vs your daily budget guide.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="rounded-xl border border-border bg-background px-3.5 py-2 text-center">
              <p className="money text-lg font-semibold text-primary">
                {streaks.underBudgetStreak}d
              </p>
              <p className="text-[11px] text-muted-foreground">Under-budget streak</p>
            </div>
            <div className="rounded-xl border border-border bg-background px-3.5 py-2 text-center">
              <p className="money text-lg font-semibold text-foreground">
                {streaks.noSpendDaysThisMonth}
              </p>
              <p className="text-[11px] text-muted-foreground">No-spend days</p>
            </div>
          </div>
        </div>

        {/* 9-Week Heatmap Grid */}
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-flow-col grid-rows-7 gap-1.5 w-max">
            {streaks.days.map((d) => (
              <div
                key={d.date}
                title={`${d.date}: ${d.spentMinor === 0 ? "No spend" : (d.spentMinor / 100).toFixed(0)}`}
                className={cn(
                  "size-5 sm:size-6 rounded-[5px] transition-transform hover:scale-110",
                  d.level === 0 && "bg-primary/20 border border-primary/30",
                  d.level === 1 && "bg-primary/45",
                  d.level === 2 && "bg-primary/75",
                  d.level === 3 && "bg-warning/75",
                  d.level === 4 && "bg-expense"
                )}
              />
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-[3px] bg-primary/20 border border-primary/30" /> No-spend day
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-[3px] bg-primary/55" /> Light spend
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-[3px] bg-warning/75" /> Near daily limit
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-[3px] bg-expense" /> Over daily limit
          </span>
        </div>
      </div>

      {/* Monthly Story (Editorial Wrapped Card) */}
      <div
        ref={storyRef}
        className="surface-card p-6 bg-primary/[0.03] border-primary/20"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
            <Sparkles className="size-3.5" />
            <span>Monthly Story · {formatMonthLabel(monthKey)}</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={exportingPng}
            onClick={() => void handleExportStoryPng()}
            className="h-7 gap-1.5 text-xs"
          >
            <Download className="size-3" />
            {exportingPng ? "Saving..." : "Share PNG"}
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mt-3">
          <div className="rounded-xl bg-card border border-border/70 p-4">
            <p className="text-xs text-muted-foreground">Top Category</p>
            <p className="mt-1 font-serif text-lg text-foreground">
              {monthlyStory.topCat?.name ?? "None yet"}
            </p>
            {monthlyStory.topCat && (
              <p className="text-xs text-muted-foreground mt-0.5">
                <MoneyDisplay
                  minor={monthlyStory.topCat.amountMinor}
                  currency={currency}
                  hideDecimalsIfWhole
                />{" "}
                ({monthlyStory.topCat.share}% of spend)
              </p>
            )}
          </div>
          <div className="rounded-xl bg-card border border-border/70 p-4">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Calendar className="size-3" /> Biggest Spend Day
            </p>
            <p className="mt-1 font-serif text-lg text-foreground">
              {monthlyStory.biggestDay ? monthlyStory.biggestDay.date : "—"}
            </p>
            {monthlyStory.biggestDay && (
              <p className="text-xs text-muted-foreground mt-0.5">
                <MoneyDisplay
                  minor={monthlyStory.biggestDay.amountMinor}
                  currency={currency}
                  hideDecimalsIfWhole
                />{" "}
                spent
              </p>
            )}
          </div>
          <div className="rounded-xl bg-card border border-border/70 p-4">
            <p className="text-xs text-muted-foreground">Net Saved</p>
            <p className="mt-1 font-serif text-lg text-foreground">
              <MoneyDisplay
                minor={monthlyStory.saved}
                currency={currency}
                showSign
                hideDecimalsIfWhole
                className={monthlyStory.saved >= 0 ? "text-income" : "text-destructive"}
              />
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {streaks.noSpendDaysThisMonth} zero-spend days logged
            </p>
          </div>
        </div>
      </div>

      {/* B1: Create Recurring Rule Modal */}
      <ModalShell
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        title="New Recurring Rule"
        subtitle="Automatically post rent, salary, or subscriptions on schedule."
        size="sm"
      >
        <form onSubmit={handleCreateRule} className="space-y-3.5">
          <div className="space-y-1">
            <Label htmlFor="rule-title">Title</Label>
            <Input
              id="rule-title"
              placeholder="Rent, Salary, Netflix..."
              value={ruleTitle}
              onChange={(e) => setRuleTitle(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="rule-type">Type</Label>
              <select
                id="rule-type"
                value={ruleType}
                onChange={(e) => {
                  const next = e.target.value as "expense" | "income";
                  setRuleType(next);
                  const first = categories.find((c) => c.type === next && !c.archived);
                  if (first) setRuleCategoryId(first.id);
                }}
                className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rule-amount">Amount ({currency})</Label>
              <Input
                id="rule-amount"
                type="number"
                min="1"
                value={ruleAmount}
                onChange={(e) => setRuleAmount(e.target.value)}
                className="money"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="rule-freq">Frequency</Label>
              <select
                id="rule-freq"
                value={ruleFreq}
                onChange={(e) =>
                  setRuleFreq(e.target.value as "monthly" | "weekly" | "yearly")
                }
                className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rule-date">Next Due Date</Label>
              <Input
                id="rule-date"
                type="date"
                value={ruleNextDate}
                onChange={(e) => setRuleNextDate(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="rule-cat">Category</Label>
              <select
                id="rule-cat"
                value={ruleCategoryId}
                onChange={(e) => setRuleCategoryId(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
              >
                {categories
                  .filter((c) => c.type === ruleType && !c.archived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rule-acc">Account</Label>
              <select
                id="rule-acc"
                value={ruleAccountId}
                onChange={(e) => setRuleAccountId(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={ruleAutoPost}
              onChange={(e) => setRuleAutoPost(e.target.checked)}
              className="accent-primary"
            />
            Auto-post on due date (uncheck to confirm manually in Due inbox)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRuleModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Rule</Button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
