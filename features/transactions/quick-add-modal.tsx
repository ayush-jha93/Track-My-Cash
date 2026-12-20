"use client";

import { useMemo, useRef, useState } from "react";
import { Sparkles, ArrowLeftRight, Repeat, Calendar, Tag, Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ModalShell } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { parseQuickAdd } from "@/lib/quick-add-parser";
import { parseReceiptText } from "@/lib/receipt-parser";
import { formatMoney, fromMinorUnits, toMinorUnits, type CurrencyCode } from "@/lib/money";
import { todayYMD } from "@/lib/dates";
import { transactionFormSchema, type TxnType } from "@/lib/schemas";
import {
  TRANSFER_CATEGORY_ID,
  type AccountRecord,
  type CategoryRecord,
  type TransactionRecord,
} from "@/lib/db";
import { addTransaction, updateTransaction } from "@/hooks/use-finance-data";
import { cn } from "@/lib/utils";

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  currency: CurrencyCode;
  editing?: TransactionRecord | null;
  defaultType?: TxnType;
}

export function QuickAddModal({
  open,
  onClose,
  accounts,
  categories,
  currency,
  editing,
  defaultType = "expense",
}: QuickAddModalProps) {
  const initialType: TxnType = editing?.type ?? defaultType;
  const initialCategoryId =
    editing?.categoryId ??
    categories.find((c) => c.type === (initialType === "income" ? "income" : "expense"))?.id ??
    "";

  const [quickInput, setQuickInput] = useState("");
  const [type, setType] = useState<TxnType>(initialType);
  const [amount, setAmount] = useState(
    editing ? String(fromMinorUnits(editing.amountMinor)) : ""
  );
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [accountId, setAccountId] = useState(editing?.accountId ?? accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(editing?.toAccountId ?? accounts[1]?.id ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [date, setDate] = useState(editing?.date ?? todayYMD());
  const [tagsRaw, setTagsRaw] = useState(editing ? editing.tags.join(", ") : "");
  const [isRecurring, setIsRecurring] = useState(Boolean(editing?.isRecurring));
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement>(null);

  async function handleReceiptScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setError("");
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      const { data } = await worker.recognize(file);
      await worker.terminate();

      const parsed = parseReceiptText(data.text || "");
      setType("expense");
      if (parsed.merchant) setNote(parsed.merchant);
      if (parsed.amountMinor) {
        setAmount(String(fromMinorUnits(parsed.amountMinor)));
        toast.success(`Scanned ${parsed.merchant} — review & save`);
      } else {
        toast.info("Receipt read, but total amount wasn't clear. Please enter amount.");
      }
    } catch {
      toast.error("Could not scan receipt image");
    } finally {
      setScanning(false);
      if (receiptInputRef.current) receiptInputRef.current.value = "";
    }
  }

  const filteredCategories = useMemo(
    () =>
      categories.filter(
        (c) =>
          !c.archived &&
          c.id !== TRANSFER_CATEGORY_ID &&
          c.type === (type === "income" ? "income" : "expense")
      ),
    [categories, type]
  );

  const parsedQuick = useMemo(() => parseQuickAdd(quickInput), [quickInput]);

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!parsedQuick) return;

    const matchedCat =
      categories.find(
        (c) =>
          c.type === (parsedQuick.type === "income" ? "income" : "expense") &&
          c.name.toLowerCase() === parsedQuick.suggestedCategoryName.toLowerCase()
      ) ??
      categories.find(
        (c) => c.type === (parsedQuick.type === "income" ? "income" : "expense")
      );

    await addTransaction({
      type: parsedQuick.type,
      amountMinor: parsedQuick.amountMinor,
      categoryId: matchedCat?.id ?? "cat-other-exp",
      accountId: accountId || accounts[0]?.id || "acc-bank",
      note: parsedQuick.note,
      date: parsedQuick.date,
      tags: parsedQuick.tags,
      isRecurring: parsedQuick.suggestedCategoryName === "Subscriptions",
    });
    onClose();
  }

  async function handleStructuredSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const tags = tagsRaw
      .split(",")
      .map((s) => s.trim().replace(/^#/, "").toLowerCase())
      .filter(Boolean);

    const parsed = transactionFormSchema.safeParse({
      type,
      amount,
      categoryId: type === "transfer" ? TRANSFER_CATEGORY_ID : categoryId,
      accountId,
      toAccountId: type === "transfer" ? toAccountId : undefined,
      note,
      date,
      tags,
      isRecurring,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your inputs");
      return;
    }

    if (type === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setError("Select two different accounts for a transfer.");
      return;
    }

    const payload = {
      type: parsed.data.type,
      amountMinor: toMinorUnits(parsed.data.amount),
      categoryId: parsed.data.categoryId,
      accountId: parsed.data.accountId,
      toAccountId: parsed.data.toAccountId,
      note: parsed.data.note,
      date: parsed.data.date,
      tags: parsed.data.tags,
      isRecurring: parsed.data.isRecurring,
    };

    if (editing) {
      await updateTransaction(editing.id, payload);
    } else {
      await addTransaction(payload);
    }
    onClose();
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={editing ? "Edit transaction" : "Record transaction"}
      subtitle={
        editing
          ? "Changes are saved locally with instant Undo."
          : "Type naturally below for 3-second entry, or use the detailed form."
      }
    >
      {/* 3-Second Natural Language Quick Add + On-Device Receipt OCR */}
      {!editing && (
        <form onSubmit={handleQuickSubmit} className="mb-5">
          <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-medium text-primary">
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-3.5" />
                Quick Add — &ldquo;chai 40 yesterday #office&rdquo;
              </span>
              <div>
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleReceiptScan}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => receiptInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-card px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-60"
                >
                  {scanning ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <Camera className="size-3 text-primary" />
                  )}
                  {scanning ? "Scanning..." : "Scan Receipt"}
                </button>
              </div>
            </div>
            <div className="flex gap-2">
              <Input
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder="swiggy 450 yesterday"
                autoFocus
                className="bg-card h-10 text-sm"
              />
              <Button type="submit" disabled={!parsedQuick} className="h-10 px-4">
                Save
              </Button>
            </div>
            {parsedQuick && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                <Badge
                  variant="secondary"
                  className={cn(
                    "font-medium",
                    parsedQuick.type === "income"
                      ? "bg-income/15 text-income"
                      : "bg-expense/15 text-expense"
                  )}
                >
                  {parsedQuick.type}
                </Badge>
                <span className="money font-semibold text-foreground">
                  {formatMoney(parsedQuick.amountMinor, currency, { hideDecimalsIfWhole: true })}
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-foreground">{parsedQuick.note}</span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">{parsedQuick.suggestedCategoryName}</span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">{parsedQuick.date}</span>
                {parsedQuick.tags.map((t) => (
                  <Badge key={t} variant="outline" className="text-[11px]">
                    #{t}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </form>
      )}

      {/* Structured Form */}
      <form onSubmit={handleStructuredSubmit} className="space-y-4">
        {/* Segmented Type Control */}
        <div className="grid grid-cols-3 rounded-xl bg-muted p-1">
          {(["expense", "income", "transfer"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setType(t);
                if (t !== "transfer") {
                  const firstCat = categories.find((c) => c.type === t);
                  if (firstCat) setCategoryId(firstCat.id);
                }
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium capitalize transition-all",
                type === t
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t === "transfer" && <ArrowLeftRight className="size-3.5" />}
              {t}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="txn-amount">Amount ({currency})</Label>
            <Input
              id="txn-amount"
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="money h-10 text-base font-medium"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="txn-date" className="flex items-center gap-1.5">
              <Calendar className="size-3.5 text-muted-foreground" />
              Date
            </Label>
            <Input
              id="txn-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="txn-account">
              {type === "transfer" ? "From Account" : "Account"}
            </Label>
            <select
              id="txn-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          {type === "transfer" ? (
            <div className="space-y-1.5">
              <Label htmlFor="txn-to-account">To Account</Label>
              <select
                id="txn-to-account"
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="txn-category">Category</Label>
              <select
                id="txn-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                {filteredCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="txn-note">Merchant or Note</Label>
          <Input
            id="txn-note"
            placeholder={type === "transfer" ? "Moved to savings" : "Blue Tokai Coffee, Netflix, Rent..."}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="h-10"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="txn-tags" className="flex items-center gap-1.5">
              <Tag className="size-3.5 text-muted-foreground" />
              Tags (comma separated)
            </Label>
            <Input
              id="txn-tags"
              placeholder="office, trip, gift"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              className="h-10"
            />
          </div>

          {type !== "transfer" && (
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 py-2.5 text-sm w-full hover:bg-muted/50 transition-colors">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="size-4 accent-primary"
                />
                <Repeat className="size-3.5 text-muted-foreground" />
                <span>Recurring / Subscription</span>
              </label>
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="h-10 px-5">
            {editing ? "Save changes" : "Add transaction"}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}
