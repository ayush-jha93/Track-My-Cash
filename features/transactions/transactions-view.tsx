"use client";

import { useMemo, useState } from "react";
import {
  Download,
  Edit3,
  FileText,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { exportMonthlyPdfReport } from "@/lib/pdf-report";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { MoneyDisplay } from "@/components/money-display";
import { CategoryIcon } from "@/components/category-icon";
import { CsvImportModal } from "@/features/transactions/csv-import-modal";
import type {
  AccountRecord,
  CategoryRecord,
  TransactionRecord,
} from "@/lib/db";
import { formatDisplayDate, isInMonth, todayYMD } from "@/lib/dates";
import type { CurrencyCode } from "@/lib/money";
import { transactionsToCSV } from "@/lib/finance-engine";
import {
  emptyTrash,
  purgeTransaction,
  restoreTransaction,
  softDeleteTransaction,
} from "@/hooks/use-finance-data";
import { cn } from "@/lib/utils";

interface TransactionsViewProps {
  monthKey: string;
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  transactions: TransactionRecord[];
  trashedTransactions: TransactionRecord[];
  currency: CurrencyCode;
  onQuickAdd: () => void;
  onEdit: (txn: TransactionRecord) => void;
}

const PAGE_SIZE = 15;

export function TransactionsView({
  monthKey,
  accounts,
  categories,
  transactions,
  trashedTransactions,
  currency,
  onQuickAdd,
  onEdit,
}: TransactionsViewProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "income" | "expense" | "transfer">("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState<"all" | "month">("all");
  const [sortBy, setSortBy] = useState<"date-desc" | "date-asc" | "amount-desc" | "amount-asc">(
    "date-desc"
  );
  const [showTrash, setShowTrash] = useState(false);
  const [csvWizardOpen, setCsvWizardOpen] = useState(false);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((t) => {
      if (scopeFilter === "month" && !isInMonth(t.date, monthKey)) return false;
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (categoryFilter !== "all" && t.categoryId !== categoryFilter) return false;
      if (accountFilter !== "all" && t.accountId !== accountFilter && t.toAccountId !== accountFilter)
        return false;
      if (q) {
        const cat = categories.find((c) => c.id === t.categoryId)?.name.toLowerCase() ?? "";
        const acc = accounts.find((a) => a.id === t.accountId)?.name.toLowerCase() ?? "";
        const hay = `${t.note.toLowerCase()} ${cat} ${acc} ${t.tags.join(" ")}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "date-asc":
          return a.date.localeCompare(b.date);
        case "amount-desc":
          return b.amountMinor - a.amountMinor;
        case "amount-asc":
          return a.amountMinor - b.amountMinor;
        default:
          return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
      }
    });
  }, [
    transactions,
    search,
    typeFilter,
    categoryFilter,
    accountFilter,
    scopeFilter,
    monthKey,
    sortBy,
    categories,
    accounts,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function handleExportCSV() {
    const csv = transactionsToCSV(filtered, categories, accounts);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `track-my-cash-${todayYMD()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} transactions to CSV`);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Ledger
          </p>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">
            Transactions
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCsvWizardOpen(true)}
            className="h-9 gap-1.5"
          >
            <Upload className="size-3.5" /> Import CSV
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCSV} className="h-9 gap-1.5">
            <Download className="size-3.5" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              exportMonthlyPdfReport({
                monthKey,
                transactions,
                categories,
                accounts,
                currency,
              });
              toast.success(`Downloaded PDF report for ${monthKey}`);
            }}
            className="h-9 gap-1.5"
          >
            <FileText className="size-3.5" /> PDF Report
          </Button>
          <Button
            variant={showTrash ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setShowTrash((v) => !v)}
            className="h-9 gap-1.5"
          >
            <Trash2 className="size-3.5" />
            Trash
            {trashedTransactions.length > 0 && (
              <Badge variant="secondary" className="ml-0.5 text-[10px]">
                {trashedTransactions.length}
              </Badge>
            )}
          </Button>
          <Button onClick={onQuickAdd} size="sm" className="h-9 gap-1.5">
            <Plus className="size-3.5" /> Add
          </Button>
        </div>
      </div>

      {/* Trash Panel */}
      {showTrash && (
        <div className="surface-card p-5 border-destructive/30">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-medium text-foreground">Trash</h2>
              <p className="text-xs text-muted-foreground">
                Deleted entries stay here so you can restore mistakes anytime.
              </p>
            </div>
            {trashedTransactions.length > 0 && (
              <Button variant="destructive" size="sm" onClick={() => void emptyTrash()}>
                Empty Trash
              </Button>
            )}
          </div>
          {trashedTransactions.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">Trash is empty.</p>
          ) : (
            <div className="divide-y divide-border/60">
              {trashedTransactions.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{t.note || "Transaction"}</p>
                    <p className="text-xs text-muted-foreground">{t.date}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <MoneyDisplay minor={t.amountMinor} currency={currency} hideDecimalsIfWhole />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void restoreTransaction(t.id)}
                      className="gap-1"
                    >
                      <RotateCcw className="size-3" /> Restore
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void purgeTransaction(t.id)}
                      className="text-destructive"
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="surface-card p-4 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search merchants, notes, categories, or #tags..."
              className="h-9 pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by time scope"
              value={scopeFilter}
              onChange={(e) => {
                setScopeFilter(e.target.value as "all" | "month");
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs outline-none"
            >
              <option value="all">All dates</option>
              <option value="month">Selected month</option>
            </select>

            <select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as "all" | "income" | "expense" | "transfer");
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs outline-none"
            >
              <option value="all">All types</option>
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
              <option value="transfer">Transfers</option>
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs outline-none"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by account"
              value={accountFilter}
              onChange={(e) => {
                setAccountFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs outline-none"
            >
              <option value="all">All accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort transactions"
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as "date-desc" | "date-asc" | "amount-desc" | "amount-asc"
                )
              }
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs outline-none"
            >
              <option value="date-desc">Newest first</option>
              <option value="date-asc">Oldest first</option>
              <option value="amount-desc">Highest amount</option>
              <option value="amount-asc">Lowest amount</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Showing {paginated.length} of {filtered.length} entries
          </span>
          {(search || typeFilter !== "all" || categoryFilter !== "all" || accountFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setTypeFilter("all");
                setCategoryFilter("all");
                setAccountFilter("all");
                setScopeFilter("all");
              }}
              className="font-medium text-primary hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Ledger List */}
      <div className="surface-card overflow-hidden">
        {paginated.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-muted-foreground">No matching transactions found.</p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {paginated.map((txn) => {
              const cat = categories.find((c) => c.id === txn.categoryId);
              const acc = accounts.find((a) => a.id === txn.accountId);
              const toAcc = txn.toAccountId
                ? accounts.find((a) => a.id === txn.toAccountId)
                : null;

              return (
                <div
                  key={txn.id}
                  className="group flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 hover:bg-muted/35 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon
                      name={txn.type === "transfer" ? "transfer" : cat?.icon}
                      color={txn.type === "transfer" ? "#2b6cb0" : cat?.color}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {txn.note || cat?.name || "Transaction"}
                        </p>
                        {txn.isRecurring && (
                          <span
                            title="Recurring"
                            className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                          >
                            <Repeat className="size-2.5" />
                            Recurring
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span>{txn.type === "transfer" ? "Transfer" : cat?.name}</span>
                        <span>·</span>
                        <span>
                          {acc?.name}
                          {toAcc ? ` → ${toAcc.name}` : ""}
                        </span>
                        <span>·</span>
                        <span>{formatDisplayDate(txn.date)}</span>
                        {txn.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded bg-muted/80 px-1.5 py-0.2 text-[10px] text-muted-foreground"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    <MoneyDisplay
                      minor={txn.type === "expense" ? -txn.amountMinor : txn.amountMinor}
                      currency={currency}
                      showSign={txn.type === "income"}
                      hideDecimalsIfWhole
                      className={cn(
                        "text-sm font-semibold",
                        txn.type === "income"
                          ? "text-income"
                          : txn.type === "transfer"
                            ? "text-muted-foreground"
                            : "text-foreground"
                      )}
                    />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(txn)}
                        aria-label="Edit transaction"
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      >
                        <Edit3 className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void softDeleteTransaction(txn.id)}
                        aria-label="Delete transaction"
                        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border/60 px-4 py-3 text-xs text-muted-foreground">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <CsvImportModal
        open={csvWizardOpen}
        onClose={() => setCsvWizardOpen(false)}
        accounts={accounts}
        categories={categories}
        existingTransactions={transactions}
        currency={currency}
      />
    </div>
  );
}
