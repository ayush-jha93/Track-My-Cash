"use client";

import { useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import {
  Command,
  Eye,
  EyeOff,
  Landmark,
  LayoutDashboard,
  Moon,
  MoreHorizontal,
  PieChart,
  PiggyBank,
  Plus,
  Radar,
  Receipt,
  Settings,
  Sun,
} from "lucide-react";
import { ModalShell } from "@/components/modal-shell";
import { useFinanceData, updateSettings } from "@/hooks/use-finance-data";
import { currentMonthKey, todayYMD } from "@/lib/dates";
import { transactionsToCSV } from "@/lib/finance-engine";
import type { TransactionRecord } from "@/lib/db";
import type { TxnType } from "@/lib/schemas";
import { CommandPalette, type NavTab } from "@/components/command-palette";
import { QuickAddModal } from "@/features/transactions/quick-add-modal";
import { DashboardView } from "@/features/dashboard/dashboard-view";
import { TransactionsView } from "@/features/transactions/transactions-view";
import { BudgetsView } from "@/features/budgets/budgets-view";
import { MoneyJarsView } from "@/features/jars/money-jars-view";
import { LoansAndSplitsView } from "@/features/loans/loans-and-splits-view";
import { RadarAndStreaksView } from "@/features/radar/radar-and-streaks-view";
import { SettingsView } from "@/features/settings/settings-view";
import { getCopy } from "@/lib/i18n";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "dashboard", label: "Overview", shortLabel: "Home", icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", shortLabel: "Ledger", icon: Receipt },
  { id: "budgets", label: "Budgets", shortLabel: "Budgets", icon: PieChart },
  { id: "jars", label: "Money Jars", shortLabel: "Jars", icon: PiggyBank },
  { id: "loans", label: "Loans & Splits", shortLabel: "Loans", icon: Landmark },
  { id: "radar", label: "Radar & Streaks", shortLabel: "Radar", icon: Radar },
  { id: "settings", label: "Settings", shortLabel: "Settings", icon: Settings },
];

export function AppShell() {
  const {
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
  } = useFinanceData();
  const copy = getCopy(settings.locale);

  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [monthKey, setMonthKey] = useState(() => currentMonthKey());
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddType, setQuickAddType] = useState<TxnType>("expense");
  const [editingTxn, setEditingTxn] = useState<TransactionRecord | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  function openQuickAdd(type: TxnType = "expense") {
    setEditingTxn(null);
    setQuickAddType(type);
    setQuickAddOpen(true);
  }

  function openEdit(txn: TransactionRecord) {
    setEditingTxn(txn);
    setQuickAddOpen(true);
  }

  function handleExportCSV() {
    const csv = transactionsToCSV(transactions, categories, accounts);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `track-my-cash-${todayYMD()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported ledger to CSV");
  }

  const togglePrivacy = () => {
    void updateSettings({ privacyBlur: !settings.privacyBlur });
  };

  const toggleTheme = () => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  };

  return (
    <div
      className={cn(
        "min-h-dvh bg-background text-foreground flex flex-col lg:flex-row",
        settings.privacyBlur && "privacy-blur"
      )}
    >
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-sidebar-border lg:bg-sidebar lg:sticky lg:top-0 lg:h-dvh">
        <div className="flex items-center justify-between px-5 pt-6 pb-5">
          <Logo subtitle={copy.brandSub} />
        </div>

        {/* Cmd+K Trigger */}
        <div className="px-4 pb-3">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="flex w-full items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground hover:border-foreground/20 hover:text-foreground transition-colors"
          >
            <span className="flex items-center gap-2">
              <Command className="size-3.5" />
              Quick command...
            </span>
            <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
          </button>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{copy.nav[item.id]}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Utility Actions */}
        <div className="border-t border-sidebar-border p-3 space-y-1.5">
          <button
            type="button"
            onClick={togglePrivacy}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
          >
            <span className="flex items-center gap-2">
              {settings.privacyBlur ? <EyeOff className="size-3.5 text-primary" /> : <Eye className="size-3.5" />}
              Privacy Blur
            </span>
            <span className="text-[10px] uppercase">
              {settings.privacyBlur ? "On" : "Off"}
            </span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
          >
            <span className="flex items-center gap-2">
              {mounted && resolvedTheme === "dark" ? (
                <Sun className="size-3.5" />
              ) : (
                <Moon className="size-3.5" />
              )}
              Appearance
            </span>
            <span className="text-[10px] uppercase">
              {mounted ? resolvedTheme : "auto"}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Top Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border/70 bg-background/85 px-4 py-3 backdrop-blur-md lg:hidden">
        <Logo size="sm" />

        {/* Tablet horizontal nav pills */}
        <nav className="hidden sm:flex items-center gap-1" aria-label="Tablet navigation">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={cn(
                "rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                activeTab === item.id
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {item.shortLabel}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            aria-label="Command palette"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Command className="size-4" />
          </button>
          <button
            type="button"
            onClick={togglePrivacy}
            aria-label="Toggle privacy blur"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {settings.privacyBlur ? (
              <EyeOff className="size-4 text-primary" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {mounted && resolvedTheme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 px-4 py-6 pb-28 sm:px-6 lg:px-10 lg:py-8 lg:pb-12">
        <div className="mx-auto max-w-6xl">
          {!ready ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-9 w-48 rounded-lg bg-muted" />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="h-52 rounded-2xl bg-muted lg:col-span-5" />
                <div className="h-52 rounded-2xl bg-muted lg:col-span-7" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === "dashboard" && (
                <DashboardView
                  monthKey={monthKey}
                  onMonthChange={setMonthKey}
                  accounts={accounts}
                  categories={categories}
                  transactions={transactions}
                  budgets={budgets}
                  fxRates={fxRates}
                  settings={settings}
                  onQuickAdd={openQuickAdd}
                  onEditTransaction={openEdit}
                  onNavigate={setActiveTab}
                />
              )}
              {activeTab === "transactions" && (
                <TransactionsView
                  monthKey={monthKey}
                  accounts={accounts}
                  categories={categories}
                  transactions={transactions}
                  trashedTransactions={trashedTransactions}
                  currency={settings.currency}
                  onQuickAdd={() => openQuickAdd("expense")}
                  onEdit={openEdit}
                />
              )}
              {activeTab === "budgets" && (
                <BudgetsView
                  monthKey={monthKey}
                  categories={categories}
                  transactions={transactions}
                  budgets={budgets}
                  settings={settings}
                />
              )}
              {activeTab === "jars" && (
                <MoneyJarsView
                  monthKey={monthKey}
                  accounts={accounts}
                  goals={goals}
                  transactions={transactions}
                  settings={settings}
                />
              )}
              {activeTab === "loans" && (
                <LoansAndSplitsView
                  accounts={accounts}
                  loans={loans}
                  splits={splits}
                  settings={settings}
                />
              )}
              {activeTab === "radar" && (
                <RadarAndStreaksView
                  monthKey={monthKey}
                  accounts={accounts}
                  categories={categories}
                  transactions={transactions}
                  recurringRules={recurringRules}
                  settings={settings}
                />
              )}
              {activeTab === "settings" && (
                <SettingsView
                  accounts={accounts}
                  categories={categories}
                  fxRates={fxRates}
                  settings={settings}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-card/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur-md sm:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab("dashboard")}
          className={cn(
            "flex min-w-12 flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
            activeTab === "dashboard" ? "text-primary" : "text-muted-foreground"
          )}
        >
          <LayoutDashboard className="size-5" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("transactions")}
          className={cn(
            "flex min-w-12 flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
            activeTab === "transactions" ? "text-primary" : "text-muted-foreground"
          )}
        >
          <Receipt className="size-5" />
          <span>Ledger</span>
        </button>

        {/* Thumb-reach Center Quick Add FAB */}
        <button
          type="button"
          onClick={() => openQuickAdd("expense")}
          aria-label="Quick Add transaction"
          className="-mt-6 flex size-13 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg active:scale-95 transition-transform"
        >
          <Plus className="size-6" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("jars")}
          className={cn(
            "flex min-w-12 flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
            activeTab === "jars" ? "text-primary" : "text-muted-foreground"
          )}
        >
          <PiggyBank className="size-5" />
          <span>Jars</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          aria-label="Open more navigation tabs"
          className={cn(
            "flex min-w-12 flex-col items-center gap-0.5 py-1 text-[10px] font-medium",
            activeTab === "budgets" ||
              activeTab === "loans" ||
              activeTab === "radar" ||
              activeTab === "settings"
              ? "text-primary"
              : "text-muted-foreground"
          )}
        >
          <MoreHorizontal className="size-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile "More" Sheet (A1: reaches Budgets, Loans & Splits, Radar, Settings) */}
      <ModalShell
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title="More"
        subtitle="Jump to any workspace view"
        size="sm"
      >
        <div className="grid grid-cols-2 gap-2.5">
          {(["budgets", "loans", "radar", "settings"] as const).map((tabId) => {
            const item = NAV_ITEMS.find((n) => n.id === tabId)!;
            const Icon = item.icon;
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => {
                  setActiveTab(tabId);
                  setMobileMoreOpen(false);
                }}
                className={cn(
                  "flex items-center gap-3 rounded-xl border p-3.5 text-left text-sm font-medium transition-colors",
                  active
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border bg-background text-foreground hover:bg-muted"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{copy.nav[tabId]}</span>
              </button>
            );
          })}
        </div>
      </ModalShell>

      {/* Modals & Command Palette */}
      <QuickAddModal
        key={editingTxn?.id ?? (quickAddOpen ? `new-${quickAddType}` : "closed")}
        open={quickAddOpen}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingTxn(null);
        }}
        accounts={accounts}
        categories={categories}
        currency={settings.currency}
        editing={editingTxn}
        defaultType={quickAddType}
      />

      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        onNavigate={setActiveTab}
        onQuickAdd={(t) => openQuickAdd(t)}
        privacyBlur={settings.privacyBlur}
        onTogglePrivacy={togglePrivacy}
        onExportCSV={handleExportCSV}
      />
    </div>
  );
}
