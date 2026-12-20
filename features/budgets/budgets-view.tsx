"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyDisplay } from "@/components/money-display";
import { CategoryIcon } from "@/components/category-icon";
import type {
  AppSettingsRecord,
  BudgetRecord,
  CategoryRecord,
  TransactionRecord,
} from "@/lib/db";
import {
  formatMonthLabel,
  getLastNMonthKeys,
  isInMonth,
  shiftMonthKey,
} from "@/lib/dates";
import { fromMinorUnits, toMinorUnits } from "@/lib/money";
import { calculateEffectiveBudgetLimit } from "@/lib/finance-engine";
import { updateSettings, upsertBudget } from "@/hooks/use-finance-data";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface BudgetsViewProps {
  monthKey: string;
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  budgets: BudgetRecord[];
  settings: AppSettingsRecord;
}

export function BudgetsView({
  monthKey,
  categories,
  transactions,
  budgets,
  settings,
}: BudgetsViewProps) {
  const currency = settings.currency;
  const [overallInput, setOverallInput] = useState(
    String(fromMinorUnits(settings.monthlyBudgetMinor))
  );
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catLimitInput, setCatLimitInput] = useState("");
  const [catRollover, setCatRollover] = useState(false);

  const [compareMonthB, setCompareMonthB] = useState(() => shiftMonthKey(monthKey, -1));
  const recentMonths = useMemo(() => getLastNMonthKeys(6, monthKey), [monthKey]);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "expense"),
    [categories]
  );

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of transactions) {
      if (t.type === "expense" && isInMonth(t.date, monthKey)) {
        map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + t.amountMinor);
      }
    }
    return map;
  }, [transactions, monthKey]);

  const compareByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of transactions) {
      if (t.type === "expense" && isInMonth(t.date, compareMonthB)) {
        map.set(t.categoryId, (map.get(t.categoryId) ?? 0) + t.amountMinor);
      }
    }
    return map;
  }, [transactions, compareMonthB]);

  const totalSpentMinor = useMemo(
    () => Array.from(spentByCategory.values()).reduce((s, v) => s + v, 0),
    [spentByCategory]
  );

  async function saveOverallBudget(e: React.FormEvent) {
    e.preventDefault();
    const minor = toMinorUnits(overallInput);
    if (minor <= 0) {
      toast.error("Enter a valid monthly budget");
      return;
    }
    await updateSettings({ monthlyBudgetMinor: minor });
    toast.success("Monthly budget updated");
  }

  async function saveCategoryBudget(categoryId: string) {
    await upsertBudget(categoryId, Number(catLimitInput || 0), catRollover);
    setEditingCatId(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
          Spending Guardrails
        </p>
        <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">
          Budgets & Comparison
        </h1>
      </div>

      {/* Overall Monthly Cap */}
      <div className="surface-card p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-serif text-xl font-medium text-foreground">
              Overall Monthly Budget ({formatMonthLabel(monthKey)})
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Drives your daily Safe-to-Spend calculation on the dashboard.
            </p>
          </div>
          <form onSubmit={saveOverallBudget} className="flex items-center gap-2">
            <Input
              type="number"
              min="0"
              value={overallInput}
              onChange={(e) => setOverallInput(e.target.value)}
              className="money h-10 w-36"
            />
            <Button type="submit" className="h-10 gap-1.5">
              <Check className="size-4" /> Save
            </Button>
          </form>
        </div>

        <div className="mt-5">
          <div className="flex items-baseline justify-between text-sm mb-2">
            <span className="text-muted-foreground">
              Spent{" "}
              <MoneyDisplay
                minor={totalSpentMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="font-semibold text-foreground"
              />{" "}
              of{" "}
              <MoneyDisplay
                minor={settings.monthlyBudgetMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="font-medium text-foreground"
              />
            </span>
            <span className="money text-xs font-medium text-muted-foreground">
              {settings.monthlyBudgetMinor > 0
                ? `${Math.round((totalSpentMinor / settings.monthlyBudgetMinor) * 100)}%`
                : "0%"}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                totalSpentMinor >= settings.monthlyBudgetMinor
                  ? "bg-destructive"
                  : totalSpentMinor >= settings.monthlyBudgetMinor * 0.8
                    ? "bg-warning"
                    : "bg-primary"
              )}
              style={{
                width: `${Math.min(
                  100,
                  settings.monthlyBudgetMinor > 0
                    ? Math.round((totalSpentMinor / settings.monthlyBudgetMinor) * 100)
                    : 0
                )}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Category Budgets Grid */}
      <div className="surface-card p-6">
        <div className="mb-4">
          <h2 className="font-serif text-xl font-medium text-foreground">Category Budgets</h2>
          <p className="text-xs text-muted-foreground">
            Click any category to set a monthly cap and get alerts at 80% and 100%.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {expenseCategories.map((cat) => {
            const budget = budgets.find((b) => b.categoryId === cat.id);
            const spent = spentByCategory.get(cat.id) ?? 0;
            const baseLimit = budget?.limitMinor ?? 0;
            const { rolloverMinor, effectiveLimitMinor } = calculateEffectiveBudgetLimit({
              categoryId: cat.id,
              monthKey,
              baseLimitMinor: baseLimit,
              rollover: Boolean(budget?.rollover),
              transactions,
            });
            const pct =
              effectiveLimitMinor > 0
                ? Math.round((spent / effectiveLimitMinor) * 100)
                : 0;
            const isEditing = editingCatId === cat.id;

            return (
              <div
                key={cat.id}
                className="rounded-xl border border-border/70 bg-background/50 p-4 transition-colors hover:border-border"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryIcon name={cat.icon} color={cat.color} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{cat.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Spent{" "}
                        <MoneyDisplay
                          minor={spent}
                          currency={currency}
                          hideDecimalsIfWhole
                          className="font-medium text-foreground"
                        />
                        {baseLimit > 0 && (
                          <>
                            {" "}
                            /{" "}
                            <MoneyDisplay
                              minor={baseLimit}
                              currency={currency}
                              hideDecimalsIfWhole
                            />
                            {rolloverMinor > 0 && (
                              <span className="text-income font-medium">
                                {" "}
                                +{" "}
                                <MoneyDisplay
                                  minor={rolloverMinor}
                                  currency={currency}
                                  hideDecimalsIfWhole
                                />{" "}
                                rolled over
                              </span>
                            )}
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {!isEditing && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setCatLimitInput(baseLimit > 0 ? String(fromMinorUnits(baseLimit)) : "");
                        setCatRollover(Boolean(budget?.rollover));
                      }}
                    >
                      {baseLimit > 0 ? "Edit" : "Set limit"}
                    </Button>
                  )}
                </div>

                {isEditing ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                    <Input
                      type="number"
                      min="0"
                      placeholder="Monthly cap (0 removes)"
                      value={catLimitInput}
                      onChange={(e) => setCatLimitInput(e.target.value)}
                      className="money h-8 w-36 text-xs"
                      autoFocus
                    />
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={catRollover}
                        onChange={(e) => setCatRollover(e.target.checked)}
                        className="accent-primary"
                      />
                      Rollover unspent
                    </label>
                    <div className="ml-auto flex gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setEditingCatId(null)}>
                        Cancel
                      </Button>
                      <Button size="sm" onClick={() => void saveCategoryBudget(cat.id)}>
                        Save
                      </Button>
                    </div>
                  </div>
                ) : effectiveLimitMinor > 0 ? (
                  <div className="mt-3">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          pct >= 100
                            ? "bg-destructive"
                            : pct >= 80
                              ? "bg-warning"
                              : "bg-primary"
                        )}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground">
                        {budget?.rollover ? "Rollover enabled" : "Resets monthly"}
                      </span>
                      {pct >= 80 ? (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 font-medium",
                            pct >= 100 ? "text-destructive" : "text-warning"
                          )}
                        >
                          <AlertTriangle className="size-3" />
                          {pct >= 100 ? `Over by ${pct - 100}%` : `${pct}% used`}
                        </span>
                      ) : (
                        <span className="money text-muted-foreground">{pct}% used</span>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Month-over-Month Side-by-Side Comparison */}
      <div className="surface-card p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-xl font-medium text-foreground flex items-center gap-2">
              <ArrowLeftRight className="size-4 text-primary" />
              Month Compare
            </h2>
            <p className="text-xs text-muted-foreground">
              See exactly where you saved or spent more compared to another month.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-foreground">{formatMonthLabel(monthKey)}</span>
            <span className="text-muted-foreground">vs</span>
            <select
              value={compareMonthB}
              onChange={(e) => setCompareMonthB(e.target.value)}
              className="h-8 rounded-lg border border-input bg-card px-2.5 text-xs outline-none"
            >
              {recentMonths
                .filter((m) => m !== monthKey)
                .map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="divide-y divide-border/60">
          {expenseCategories
            .filter(
              (c) =>
                (spentByCategory.get(c.id) ?? 0) > 0 || (compareByCategory.get(c.id) ?? 0) > 0
            )
            .map((cat) => {
              const a = spentByCategory.get(cat.id) ?? 0;
              const b = compareByCategory.get(cat.id) ?? 0;
              const delta = a - b;
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CategoryIcon name={cat.icon} color={cat.color} size="sm" />
                    <span className="truncate font-medium text-foreground">{cat.name}</span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 text-right">
                    <div className="hidden sm:block text-xs text-muted-foreground">
                      Prev:{" "}
                      <MoneyDisplay minor={b} currency={currency} hideDecimalsIfWhole />
                    </div>
                    <MoneyDisplay
                      minor={a}
                      currency={currency}
                      hideDecimalsIfWhole
                      className="font-medium text-foreground w-20"
                    />
                    <span
                      className={cn(
                        "money w-24 text-xs font-medium",
                        delta > 0
                          ? "text-expense"
                          : delta < 0
                            ? "text-income"
                            : "text-muted-foreground"
                      )}
                    >
                      {delta === 0 ? (
                        "Same"
                      ) : delta > 0 ? (
                        <>
                          +
                          <MoneyDisplay minor={delta} currency={currency} hideDecimalsIfWhole />
                        </>
                      ) : (
                        <>
                          Saved{" "}
                          <MoneyDisplay
                            minor={Math.abs(delta)}
                            currency={currency}
                            hideDecimalsIfWhole
                          />
                        </>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
