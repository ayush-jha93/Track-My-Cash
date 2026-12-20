"use client";

import { useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { AlertCircle, CheckCircle2, Copy, Upload } from "lucide-react";
import { toast } from "sonner";
import { ModalShell } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { MoneyDisplay } from "@/components/money-display";
import {
  buildCsvPreview,
  CSV_DATE_FORMATS,
  guessCsvMapping,
  type CsvColumnMapping,
  type CsvDateFormat,
} from "@/lib/csv-importer";
import {
  db,
  type AccountRecord,
  type CategoryRecord,
  type TransactionRecord,
} from "@/lib/db";
import type { CurrencyCode } from "@/lib/money";

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  existingTransactions: TransactionRecord[];
  currency: CurrencyCode;
}

export function CsvImportModal({
  open,
  onClose,
  accounts,
  categories,
  existingTransactions,
  currency,
}: CsvImportModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [filename, setFilename] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<Record<string, string>>>([]);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "acc-bank");
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    dateCol: "",
    noteCol: "",
    amountCol: "",
    debitCol: "",
    creditCol: "",
    typeCol: "",
    categoryCol: "",
    dateFormat: "auto",
  });
  const fileRef = useRef<HTMLInputElement>(null);

  function resetAndClose() {
    setStep(1);
    setFilename("");
    setHeaders([]);
    setRows([]);
    onClose();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const cols = (results.meta.fields ?? []).filter(Boolean);
        if (cols.length === 0 || results.data.length === 0) {
          toast.error("CSV file has no readable rows or headers.");
          return;
        }
        setFilename(file.name);
        setHeaders(cols);
        setRows(results.data);
        setMapping(guessCsvMapping(cols));
        setAccountId(accounts[0]?.id ?? "acc-bank");
        setStep(2);
        if (fileRef.current) fileRef.current.value = "";
      },
      error: () => {
        toast.error("Failed to parse CSV file.");
      },
    });
  }

  const previewRows = useMemo(() => {
    if (step !== 3) return [];
    return buildCsvPreview({
      rows,
      mapping,
      existingTransactions,
      categories,
    });
  }, [step, rows, mapping, existingTransactions, categories]);

  const counts = useMemo(() => {
    let valid = 0;
    let duplicate = 0;
    let invalid = 0;
    for (const r of previewRows) {
      if (r.status === "valid") valid++;
      else if (r.status === "duplicate") duplicate++;
      else invalid++;
    }
    return { valid, duplicate, invalid };
  }, [previewRows]);

  async function handleConfirmImport() {
    const validRows = previewRows.filter((r) => r.status === "valid");
    if (validRows.length === 0) {
      toast.info("No valid new rows to import.");
      return;
    }

    const now = Date.now();
    const records: TransactionRecord[] = validRows.map((r, idx) => ({
      id: `csv-${now}-${idx}`,
      type: r.type,
      amountMinor: r.amountMinor,
      categoryId: r.categoryId,
      accountId,
      note: r.note,
      date: r.date,
      tags: ["csv-import"],
      deletedAt: null,
      createdAt: now + idx,
      updatedAt: now,
    }));

    await db.transactions.bulkPut(records);
    toast.success(
      `Imported ${records.length} transaction(s)${
        counts.duplicate > 0 ? ` (${counts.duplicate} duplicate skipped)` : ""
      }`
    );
    resetAndClose();
  }

  return (
    <ModalShell
      open={open}
      onClose={resetAndClose}
      title="Import Bank Statement (CSV)"
      subtitle={`Step ${step} of 3 — ${
        step === 1
          ? "Upload CSV file"
          : step === 2
            ? "Verify columns & date format"
            : "Review rows before importing"
      }`}
      size="lg"
    >
      {step === 1 && (
        <div className="space-y-4">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 px-6 py-12 text-center hover:border-primary/50 hover:bg-muted/50 transition-colors"
          >
            <Upload className="mb-3 size-8 text-primary" />
            <p className="text-sm font-medium text-foreground">
              Click to choose a CSV statement
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Supports HDFC, SBI, ICICI, Debit/Credit columns, and Track My Cash exports.
            </p>
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Loaded <span className="font-medium text-foreground">{filename}</span> ({rows.length} rows).
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="csv-account">Import into Account</Label>
              <select
                id="csv-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="csv-date-fmt">Date Format</Label>
              <select
                id="csv-date-fmt"
                value={mapping.dateFormat}
                onChange={(e) =>
                  setMapping((m) => ({
                    ...m,
                    dateFormat: e.target.value as CsvDateFormat,
                  }))
                }
                className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
              >
                {CSV_DATE_FORMATS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            {(
              [
                ["dateCol", "Date Column *"],
                ["noteCol", "Description / Narration"],
                ["amountCol", "Single Amount Column"],
                ["debitCol", "Debit / Withdrawal Column"],
                ["creditCol", "Credit / Deposit Column"],
                ["typeCol", "Type Column (optional)"],
                ["categoryCol", "Category Column (optional)"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`csv-${key}`}>{label}</Label>
                <select
                  id={`csv-${key}`}
                  value={mapping[key]}
                  onChange={(e) =>
                    setMapping((m) => ({ ...m, [key]: e.target.value }))
                  }
                  className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
                >
                  <option value="">— None —</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button variant="ghost" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button
              disabled={
                !mapping.dateCol ||
                (!mapping.amountCol && !mapping.debitCol && !mapping.creditCol)
              }
              onClick={() => setStep(3)}
            >
              Preview Import →
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge className="bg-income/15 text-income gap-1">
              <CheckCircle2 className="size-3" /> {counts.valid} valid
            </Badge>
            <Badge variant="secondary" className="gap-1">
              <Copy className="size-3" /> {counts.duplicate} duplicates
            </Badge>
            {counts.invalid > 0 && (
              <Badge className="bg-destructive/15 text-destructive gap-1">
                <AlertCircle className="size-3" /> {counts.invalid} invalid
              </Badge>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto rounded-xl border border-border divide-y divide-border/60 text-xs">
            {previewRows.slice(0, 60).map((r) => (
              <div
                key={r.rowIndex}
                className="flex items-center justify-between gap-3 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      #{r.rowIndex}
                    </span>
                    <span className="truncate font-medium text-foreground">{r.note}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {r.date} · {r.categoryName}
                    {r.reason ? ` · ${r.reason}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.amountMinor > 0 && (
                    <MoneyDisplay
                      minor={r.type === "expense" ? -r.amountMinor : r.amountMinor}
                      currency={currency}
                      showSign={r.type === "income"}
                      hideDecimalsIfWhole
                      className="font-medium"
                    />
                  )}
                  <Badge
                    variant="secondary"
                    className={
                      r.status === "valid"
                        ? "bg-income/15 text-income"
                        : r.status === "invalid"
                          ? "bg-destructive/15 text-destructive"
                          : ""
                    }
                  >
                    {r.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button variant="ghost" onClick={() => setStep(2)}>
              ← Adjust Mapping
            </Button>
            <Button disabled={counts.valid === 0} onClick={() => void handleConfirmImport()}>
              Import {counts.valid} row{counts.valid === 1 ? "" : "s"}
            </Button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
