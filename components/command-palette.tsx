"use client";

import { useEffect } from "react";
import { Command } from "cmdk";
import {
  LayoutDashboard,
  Receipt,
  PieChart,
  PiggyBank,
  Landmark,
  Radar,
  Settings,
  Plus,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Download,
  Search,
} from "lucide-react";
import { useTheme } from "next-themes";

export type NavTab =
  | "dashboard"
  | "transactions"
  | "budgets"
  | "jars"
  | "loans"
  | "radar"
  | "settings";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (tab: NavTab) => void;
  onQuickAdd: (type?: "expense" | "income") => void;
  privacyBlur: boolean;
  onTogglePrivacy: () => void;
  onExportCSV: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
  onQuickAdd,
  privacyBlur,
  onTogglePrivacy,
  onExportCSV,
}: CommandPaletteProps) {
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
      if (e.key === "Escape" && open) {
        onOpenChange(false);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [open, onOpenChange]);

  if (!open) return null;

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div
        onClick={() => onOpenChange(false)}
        className="fixed inset-0 bg-foreground/25 backdrop-blur-[2px]"
      />
      <Command className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-border px-4">
          <Search className="size-4 text-muted-foreground shrink-0" />
          <Command.Input
            autoFocus
            placeholder="Type a command or jump to a view..."
            className="h-12 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <Command.List className="max-h-80 overflow-y-auto p-2">
          <Command.Empty className="py-8 text-center text-sm text-muted-foreground">
            No matching commands.
          </Command.Empty>

          <Command.Group
            heading="Quick Actions"
            className="px-2 py-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
          >
            <Command.Item
              onSelect={() => run(() => onQuickAdd("expense"))}
              className="mt-1 flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <Plus className="size-4 text-primary" />
              <span>Add Expense (Quick Add)</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => onQuickAdd("income"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <Plus className="size-4 text-income" />
              <span>Add Income</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(onTogglePrivacy)}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              {privacyBlur ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
              <span>{privacyBlur ? "Reveal Amounts" : "Blur Amounts (Privacy Mode)"}</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => setTheme(theme === "dark" ? "light" : "dark"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              <span>Switch to {theme === "dark" ? "Light" : "Dark"} Theme</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(onExportCSV)}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <Download className="size-4" />
              <span>Export Ledger to CSV</span>
            </Command.Item>
          </Command.Group>

          <Command.Group
            heading="Navigate"
            className="mt-2 px-2 py-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
          >
            <Command.Item
              onSelect={() => run(() => onNavigate("dashboard"))}
              className="mt-1 flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <LayoutDashboard className="size-4" />
              <span>Overview Dashboard</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => onNavigate("transactions"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <Receipt className="size-4" />
              <span>Transactions & CSV Import</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => onNavigate("budgets"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <PieChart className="size-4" />
              <span>Budgets & Month Compare</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => onNavigate("jars"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <PiggyBank className="size-4" />
              <span>Money Jars (Savings Goals)</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => onNavigate("loans"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <Landmark className="size-4" />
              <span>Loans, EMIs & Split Expenses</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => onNavigate("radar"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <Radar className="size-4" />
              <span>Subscription Radar & Streaks</span>
            </Command.Item>
            <Command.Item
              onSelect={() => run(() => onNavigate("settings"))}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground aria-selected:bg-accent"
            >
              <Settings className="size-4" />
              <span>Accounts, Categories & Settings</span>
            </Command.Item>
          </Command.Group>
        </Command.List>
      </Command>
    </div>
  );
}
