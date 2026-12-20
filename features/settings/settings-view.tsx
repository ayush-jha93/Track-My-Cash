"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalShell } from "@/components/modal-shell";
import { MoneyDisplay } from "@/components/money-display";
import { CategoryIcon } from "@/components/category-icon";
import type {
  AccountRecord,
  AppSettingsRecord,
  CategoryRecord,
} from "@/lib/db";
import {
  CURRENCY_META,
  fromMinorUnits,
  toMinorUnits,
  type CurrencyCode,
} from "@/lib/money";
import type { AccountType } from "@/lib/schemas";
import {
  exportFullBackupJson,
  parseBackupJson,
  restoreBackupPayload,
  type BackupPayload,
  type BackupSummary,
} from "@/lib/backup";
import {
  addCustomCategory,
  deleteAccountWithReassign,
  deleteCategoryWithReassign,
  loadSampleDemoData,
  removeSampleDemoData,
  setCurrency,
  updateCategory,
  updateSettings,
  upsertAccount,
} from "@/hooks/use-finance-data";

import type { FxRatesSnapshot } from "@/lib/fx";

interface SettingsViewProps {
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  fxRates: FxRatesSnapshot;
  settings: AppSettingsRecord;
}

export function SettingsView({
  accounts,
  categories,
  fxRates,
  settings,
}: SettingsViewProps) {
  // New account state
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<AccountType>("bank");
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>(settings.currency);
  const [accBalance, setAccBalance] = useState("0");

  // Edit / Delete account modal state
  const [editingAcc, setEditingAcc] = useState<AccountRecord | null>(null);
  const [editAccName, setEditAccName] = useState("");
  const [editAccType, setEditAccType] = useState<AccountType>("bank");
  const [editAccBalance, setEditAccBalance] = useState("0");
  const [deletingAcc, setDeletingAcc] = useState<AccountRecord | null>(null);
  const [reassignAccId, setReassignAccId] = useState("");

  // New category state
  const [catName, setCatName] = useState("");
  const [catType, setCatType] = useState<"expense" | "income">("expense");
  const [catColor, setCatColor] = useState("#14533c");

  // Edit / Delete category modal state
  const [editingCat, setEditingCat] = useState<CategoryRecord | null>(null);
  const [editCatName, setEditCatName] = useState("");
  const [editCatColor, setEditCatColor] = useState("#14533c");
  const [deletingCat, setDeletingCat] = useState<CategoryRecord | null>(null);
  const [reassignCatId, setReassignCatId] = useState("");

  // Backup / Restore state
  const backupFileRef = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<{
    payload: BackupPayload;
    summary: BackupSummary;
  } | null>(null);

  const [nowTs] = useState(() => Date.now());

  const backupAgeDays = useMemo(() => {
    if (!settings.lastBackupAt) return null;
    const msPerDay = 1000 * 60 * 60 * 24;
    return Math.max(0, Math.floor((nowTs - settings.lastBackupAt) / msPerDay));
  }, [settings.lastBackupAt, nowTs]);

  const showBackupNudge = backupAgeDays === null || backupAgeDays >= 14;

  async function handleExportBackup() {
    const { filename, json } = await exportFullBackupJson();
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded full JSON backup");
  }

  async function handleBackupFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = parseBackupJson(text);
    if (!res.ok) {
      toast.error(res.error);
    } else {
      setPendingBackup({ payload: res.payload, summary: res.summary });
    }
    if (backupFileRef.current) backupFileRef.current.value = "";
  }

  async function handleConfirmRestore(mode: "replace" | "merge") {
    if (!pendingBackup) return;
    await restoreBackupPayload(pendingBackup.payload, mode);
    toast.success(
      mode === "replace"
        ? "Backup restored (all tables replaced)"
        : "Backup merged with existing data"
    );
    setPendingBackup(null);
  }

  async function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!accName.trim()) return;
    await upsertAccount({
      name: accName.trim(),
      type: accType,
      openingBalanceMinor: toMinorUnits(accBalance),
      currency: accCurrency,
      color: "#14533c",
    });
    setAccName("");
    setAccBalance("0");
  }

  async function handleSaveEditAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAcc || !editAccName.trim()) return;
    await upsertAccount({
      id: editingAcc.id,
      name: editAccName.trim(),
      type: editAccType,
      openingBalanceMinor: toMinorUnits(editAccBalance),
      currency: editingAcc.currency,
      color: editingAcc.color,
    });
    setEditingAcc(null);
  }

  async function handleConfirmDeleteAccount() {
    if (!deletingAcc || !reassignAccId) return;
    await deleteAccountWithReassign(deletingAcc.id, reassignAccId);
    setDeletingAcc(null);
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    await addCustomCategory({
      name: catName.trim(),
      type: catType,
      color: catColor,
      icon: "tag",
    });
    setCatName("");
  }

  async function handleSaveEditCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCat || !editCatName.trim()) return;
    await updateCategory(editingCat.id, {
      name: editCatName.trim(),
      color: editCatColor,
    });
    setEditingCat(null);
  }

  async function handleConfirmDeleteCategory() {
    if (!deletingCat || !reassignCatId) return;
    await deleteCategoryWithReassign(deletingCat.id, reassignCatId);
    setDeletingCat(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
          Workspace
        </p>
        <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">
          Accounts & Settings
        </h1>
      </div>

      {/* Full JSON Backup & Restore (A2) */}
      <div className="surface-card p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 text-income shrink-0" />
            <div>
              <h2 className="font-serif text-xl font-medium text-foreground">
                Full Backup & Restore
              </h2>
              <p className="text-xs text-muted-foreground">
                Exports accounts, transactions, budgets, Money Jars, loans, splits, and settings to one JSON file.
              </p>
              <p className="mt-1 text-xs font-medium text-foreground">
                Last backup:{" "}
                {backupAgeDays === null
                  ? "Never backed up"
                  : backupAgeDays === 0
                    ? "Today"
                    : `${backupAgeDays} day${backupAgeDays === 1 ? "" : "s"} ago`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={backupFileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleBackupFilePicked}
              className="hidden"
            />
            <Button
              size="sm"
              onClick={() => void handleExportBackup()}
              className="gap-1.5"
            >
              <Download className="size-3.5" /> Export Backup
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => backupFileRef.current?.click()}
              className="gap-1.5"
            >
              <Upload className="size-3.5" /> Restore JSON
            </Button>
          </div>
        </div>

        {showBackupNudge && (
          <div className="flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-xs text-warning">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              Your data lives locally in this browser. Export a JSON backup regularly so clearing browser data never loses your ledger.
            </span>
          </div>
        )}
      </div>

      {/* Preferences */}
      <div className="surface-card p-6 space-y-5">
        <h2 className="font-serif text-xl font-medium text-foreground">Preferences</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="pref-currency">
              Base Currency{" "}
              <span className="text-[11px] font-normal text-muted-foreground">
                (FX: {fxRates.date})
              </span>
            </Label>
            <select
              id="pref-currency"
              value={settings.currency}
              onChange={(e) => void setCurrency(e.target.value as CurrencyCode)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none"
            >
              {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pref-locale">Language (EN / हिन्दी)</Label>
            <select
              id="pref-locale"
              value={settings.locale ?? "en"}
              onChange={(e) =>
                void updateSettings({ locale: e.target.value as "en" | "hi" })
              }
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pref-roundup">Round-Up Savings Step</Label>
            <select
              id="pref-roundup"
              value={settings.roundUpStepMinor}
              onChange={(e) =>
                void updateSettings({ roundUpStepMinor: Number(e.target.value) })
              }
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none"
            >
              <option value={1000}>Nearest 10</option>
              <option value={5000}>Nearest 50</option>
              <option value={10000}>Nearest 100</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="size-4 text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">Round-Up Savings</p>
              <p className="text-xs text-muted-foreground">
                Automatically calculate spare-change round-ups for your Money Jars.
              </p>
            </div>
          </div>
          <Button
            variant={settings.roundUpEnabled ? "default" : "outline"}
            size="sm"
            onClick={() =>
              void updateSettings({ roundUpEnabled: !settings.roundUpEnabled })
            }
          >
            {settings.roundUpEnabled ? "Enabled" : "Paused"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-4">
          <div className="flex items-center gap-3">
            {settings.privacyBlur ? (
              <EyeOff className="size-4 text-primary" />
            ) : (
              <Eye className="size-4 text-muted-foreground" />
            )}
            <div>
              <p className="text-sm font-medium text-foreground">Privacy Blur</p>
              <p className="text-xs text-muted-foreground">
                Obscure all monetary values and charts when viewing in public places.
              </p>
            </div>
          </div>
          <Button
            variant={settings.privacyBlur ? "default" : "outline"}
            size="sm"
            onClick={() => void updateSettings({ privacyBlur: !settings.privacyBlur })}
          >
            {settings.privacyBlur ? "Enabled" : "Off"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="size-4 text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">Round-Up Savings</p>
              <p className="text-xs text-muted-foreground">
                Automatically calculate spare-change round-ups for your Money Jars.
              </p>
            </div>
          </div>
          <Button
            variant={settings.roundUpEnabled ? "default" : "outline"}
            size="sm"
            onClick={() =>
              void updateSettings({ roundUpEnabled: !settings.roundUpEnabled })
            }
          >
            {settings.roundUpEnabled ? "Enabled" : "Paused"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-4">
          <div className="flex items-center gap-3">
            <Database className="size-4 text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">Sample Data</p>
              <p className="text-xs text-muted-foreground">
                Load or cleanly remove 3 months of sample data without affecting your own entries.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadSampleDemoData()}
              className="gap-1.5"
            >
              <Database className="size-3.5" /> Load Sample
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void removeSampleDemoData()}
              className="gap-1.5 text-destructive hover:text-destructive"
            >
              <Trash2 className="size-3.5" /> Remove Sample
            </Button>
          </div>
        </div>
      </div>

      {/* Accounts Manager (A7: Edit & Safe Delete with Reassignment) */}
      <div className="surface-card p-6 space-y-4">
        <h2 className="font-serif text-xl font-medium text-foreground">Accounts</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border/70 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{acc.name}</p>
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {acc.type} · Opening{" "}
                  <MoneyDisplay
                    minor={acc.openingBalanceMinor}
                    currency={settings.currency}
                    hideDecimalsIfWhole
                  />
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label={`Edit ${acc.name}`}
                  onClick={() => {
                    setEditingAcc(acc);
                    setEditAccName(acc.name);
                    setEditAccType(acc.type);
                    setEditAccBalance(String(fromMinorUnits(acc.openingBalanceMinor)));
                  }}
                  className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  <Edit3 className="size-3.5" />
                </button>
                {accounts.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Delete ${acc.name}`}
                    onClick={() => {
                      const fallback = accounts.find((a) => a.id !== acc.id);
                      setReassignAccId(fallback?.id ?? "");
                      setDeletingAcc(acc);
                    }}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddAccount}
          className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-5 border-t border-border/60"
        >
          <Input
            placeholder="New account name"
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            className="h-9"
          />
          <select
            aria-label="New account type"
            value={accType}
            onChange={(e) => setAccType(e.target.value as AccountType)}
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
          >
            <option value="bank">Bank</option>
            <option value="upi">UPI Wallet</option>
            <option value="card">Credit Card</option>
            <option value="cash">Cash</option>
            <option value="savings">Savings</option>
          </select>
          <select
            aria-label="New account currency"
            value={accCurrency}
            onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
          >
            {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <Input
            type="number"
            placeholder="Opening balance"
            value={accBalance}
            onChange={(e) => setAccBalance(e.target.value)}
            className="money h-9"
          />
          <Button type="submit" size="sm" className="h-9 gap-1.5">
            <Plus className="size-3.5" /> Add Account
          </Button>
        </form>
      </div>

      {/* Categories Manager (A7: Edit, Archive defaults, Delete custom with Reassign) */}
      <div className="surface-card p-6 space-y-4">
        <h2 className="font-serif text-xl font-medium text-foreground">Categories</h2>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className={`inline-flex items-center gap-2 rounded-xl border border-border/70 bg-background/60 px-2.5 py-1.5 text-xs ${
                cat.archived ? "opacity-50" : ""
              }`}
            >
              <CategoryIcon name={cat.icon} color={cat.color} size="sm" />
              <span className="font-medium text-foreground">{cat.name}</span>
              <span className="text-[10px] uppercase text-muted-foreground">{cat.type}</span>
              <button
                type="button"
                aria-label={`Edit ${cat.name}`}
                onClick={() => {
                  setEditingCat(cat);
                  setEditCatName(cat.name);
                  setEditCatColor(cat.color);
                }}
                className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Edit3 className="size-3" />
              </button>
              {cat.isDefault ? (
                <button
                  type="button"
                  aria-label={cat.archived ? `Restore ${cat.name}` : `Archive ${cat.name}`}
                  onClick={() => void updateCategory(cat.id, { archived: !cat.archived })}
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {cat.archived ? (
                    <RotateCcw className="size-3" />
                  ) : (
                    <Archive className="size-3" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={`Delete ${cat.name}`}
                  onClick={() => {
                    const fallback = categories.find(
                      (c) => c.id !== cat.id && c.type === cat.type && !c.archived
                    );
                    setReassignCatId(fallback?.id ?? "");
                    setDeletingCat(cat);
                  }}
                  className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-3" />
                </button>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddCategory}
          className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-4 border-t border-border/60"
        >
          <Input
            placeholder="Custom category name"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            className="h-9"
          />
          <select
            aria-label="New category type"
            value={catType}
            onChange={(e) => setCatType(e.target.value as "expense" | "income")}
            className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Category color"
              value={catColor}
              onChange={(e) => setCatColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded border border-input bg-card p-1"
            />
            <span className="text-xs text-muted-foreground">Accent color</span>
          </div>
          <Button type="submit" size="sm" className="h-9 gap-1.5">
            <Plus className="size-3.5" /> Add Category
          </Button>
        </form>
      </div>

      {/* Restore Backup Preview Modal */}
      <ModalShell
        open={Boolean(pendingBackup)}
        onClose={() => setPendingBackup(null)}
        title="Restore JSON Backup"
        subtitle={
          pendingBackup
            ? `Exported ${pendingBackup.summary.exportedAt.slice(0, 10)} (schema v${pendingBackup.summary.schemaVersion})`
            : undefined
        }
        size="sm"
      >
        {pendingBackup && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs">
              <span>Accounts: {pendingBackup.summary.counts.accounts}</span>
              <span>Categories: {pendingBackup.summary.counts.categories}</span>
              <span>Transactions: {pendingBackup.summary.counts.transactions}</span>
              <span>Budgets: {pendingBackup.summary.counts.budgets}</span>
              <span>Money Jars: {pendingBackup.summary.counts.goals}</span>
              <span>Loans: {pendingBackup.summary.counts.loans}</span>
              <span>Splits: {pendingBackup.summary.counts.splits}</span>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => void handleConfirmRestore("merge")}>
                Merge with existing
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleConfirmRestore("replace")}
              >
                Replace all data
              </Button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Edit Account Modal */}
      <ModalShell
        open={Boolean(editingAcc)}
        onClose={() => setEditingAcc(null)}
        title="Edit Account"
        size="sm"
      >
        <form onSubmit={handleSaveEditAccount} className="space-y-3.5">
          <div className="space-y-1">
            <Label htmlFor="edit-acc-name">Name</Label>
            <Input
              id="edit-acc-name"
              value={editAccName}
              onChange={(e) => setEditAccName(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="edit-acc-type">Type</Label>
              <select
                id="edit-acc-type"
                value={editAccType}
                onChange={(e) => setEditAccType(e.target.value as AccountType)}
                className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
              >
                <option value="bank">Bank</option>
                <option value="upi">UPI Wallet</option>
                <option value="card">Credit Card</option>
                <option value="cash">Cash</option>
                <option value="savings">Savings</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-acc-bal">Opening Balance</Label>
              <Input
                id="edit-acc-bal"
                type="number"
                value={editAccBalance}
                onChange={(e) => setEditAccBalance(e.target.value)}
                className="money"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditingAcc(null)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </ModalShell>

      {/* Delete Account Reassign Modal */}
      <ModalShell
        open={Boolean(deletingAcc)}
        onClose={() => setDeletingAcc(null)}
        title={`Delete "${deletingAcc?.name ?? ""}"?`}
        subtitle="Existing transactions on this account will be reassigned so nothing is lost."
        size="sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reassign-acc">Reassign transactions to</Label>
            <select
              id="reassign-acc"
              value={reassignAccId}
              onChange={(e) => setReassignAccId(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
            >
              {accounts
                .filter((a) => a.id !== deletingAcc?.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeletingAcc(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!reassignAccId}
              onClick={() => void handleConfirmDeleteAccount()}
            >
              Delete & Reassign
            </Button>
          </div>
        </div>
      </ModalShell>

      {/* Edit Category Modal */}
      <ModalShell
        open={Boolean(editingCat)}
        onClose={() => setEditingCat(null)}
        title="Edit Category"
        size="sm"
      >
        <form onSubmit={handleSaveEditCategory} className="space-y-3.5">
          <div className="space-y-1">
            <Label htmlFor="edit-cat-name">Category Name</Label>
            <Input
              id="edit-cat-name"
              value={editCatName}
              onChange={(e) => setEditCatName(e.target.value)}
              required
            />
          </div>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label="Edit category color"
              value={editCatColor}
              onChange={(e) => setEditCatColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded border border-input bg-card p-1"
            />
            <span className="text-xs text-muted-foreground">Accent color</span>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditingCat(null)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </ModalShell>

      {/* Delete Category Reassign Modal */}
      <ModalShell
        open={Boolean(deletingCat)}
        onClose={() => setDeletingCat(null)}
        title={`Delete "${deletingCat?.name ?? ""}"?`}
        subtitle="Transactions using this category will be reassigned cleanly."
        size="sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reassign-cat">Reassign transactions to</Label>
            <select
              id="reassign-cat"
              value={reassignCatId}
              onChange={(e) => setReassignCatId(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
            >
              {categories
                .filter(
                  (c) =>
                    c.id !== deletingCat?.id &&
                    c.type === deletingCat?.type &&
                    !c.archived
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeletingCat(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!reassignCatId}
              onClick={() => void handleConfirmDeleteCategory()}
            >
              Delete & Reassign
            </Button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
}
