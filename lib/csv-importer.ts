import { isValid, parse } from "date-fns";
import { toYMD } from "./dates";
import { toMinorUnits } from "./money";
import type { CategoryRecord, TransactionRecord } from "./db";

export type CsvDateFormat =
  | "auto"
  | "yyyy-MM-dd"
  | "dd/MM/yyyy"
  | "dd-MM-yyyy"
  | "dd/MM/yy"
  | "dd-MMM-yy"
  | "dd-MMM-yyyy"
  | "MM/dd/yyyy";

export const CSV_DATE_FORMATS: Array<{ value: CsvDateFormat; label: string }> = [
  { value: "auto", label: "Auto-detect" },
  { value: "dd/MM/yyyy", label: "DD/MM/YYYY (HDFC / ICICI)" },
  { value: "dd-MMM-yy", label: "DD-MMM-YY (SBI e.g. 05-Jun-26)" },
  { value: "dd-MMM-yyyy", label: "DD-MMM-YYYY (e.g. 05-Jun-2026)" },
  { value: "dd-MM-yyyy", label: "DD-MM-YYYY" },
  { value: "dd/MM/yy", label: "DD/MM/YY" },
  { value: "yyyy-MM-dd", label: "YYYY-MM-DD (ISO)" },
  { value: "MM/dd/yyyy", label: "MM/DD/YYYY (US)" },
];

const AUTO_FORMAT_ORDER: Exclude<CsvDateFormat, "auto">[] = [
  "yyyy-MM-dd",
  "dd/MM/yyyy",
  "dd-MM-yyyy",
  "dd-MMM-yyyy",
  "dd-MMM-yy",
  "dd/MM/yy",
  "MM/dd/yyyy",
];

export interface CsvColumnMapping {
  dateCol: string;
  noteCol: string;
  amountCol: string;
  debitCol: string;
  creditCol: string;
  typeCol: string;
  categoryCol: string;
  dateFormat: CsvDateFormat;
}

export interface CsvPreviewRow {
  rowIndex: number;
  status: "valid" | "duplicate" | "invalid";
  reason?: string;
  date: string;
  type: "income" | "expense";
  amountMinor: number;
  note: string;
  categoryId: string;
  categoryName: string;
}

/**
 * Parse a date string according to the chosen format (or auto-detect).
 * Returns YYYY-MM-DD or null if invalid — NEVER silently defaults to today.
 */
export function parseCsvDate(raw: string, formatChoice: CsvDateFormat = "auto"): string | null {
  const value = raw.trim();
  if (!value) return null;

  const formatsToTry =
    formatChoice === "auto" ? AUTO_FORMAT_ORDER : [formatChoice];

  const ref = new Date(2000, 0, 1);
  for (const fmt of formatsToTry) {
    const parsed = parse(value, fmt, ref);
    if (isValid(parsed)) {
      const year = parsed.getFullYear();
      if (year >= 1990 && year <= 2100) {
        return toYMD(parsed);
      }
    }
  }
  return null;
}

/**
 * Guess sensible default column mapping from CSV headers (HDFC, SBI, ICICI, Track My Cash).
 */
export function guessCsvMapping(headers: string[]): CsvColumnMapping {
  const findCol = (patterns: RegExp[]) =>
    headers.find((h) => patterns.some((p) => p.test(h.trim()))) ?? "";

  return {
    dateCol: findCol([/^txn\s*date$/i, /^transaction\s*date$/i, /^value\s*date$/i, /^date$/i]),
    noteCol: findCol([
      /narration/i,
      /description/i,
      /particulars/i,
      /remarks/i,
      /merchant/i,
      /note/i,
    ]),
    amountCol: findCol([/^amount$/i, /^value$/i, /^txn\s*amount$/i]),
    debitCol: findCol([/debit/i, /withdrawal/i, /dr\b/i]),
    creditCol: findCol([/credit/i, /deposit/i, /cr\b/i]),
    typeCol: findCol([/^type$/i, /cr\/dr/i, /dr\/cr/i]),
    categoryCol: findCol([/category/i]),
    dateFormat: "auto",
  };
}

function parseNumericCell(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = String(raw).replace(/[₹$€£,\s]/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Build row-by-row preview with strict date parsing, Debit/Credit support, and duplicate detection.
 */
export function buildCsvPreview(params: {
  rows: Array<Record<string, string>>;
  mapping: CsvColumnMapping;
  existingTransactions: TransactionRecord[];
  categories: CategoryRecord[];
}): CsvPreviewRow[] {
  const { rows, mapping, existingTransactions, categories } = params;

  const existingSignatures = new Set(
    existingTransactions
      .filter((t) => !t.deletedAt)
      .map((t) => `${t.date}|${t.amountMinor}|${t.note.trim().toLowerCase()}`)
  );

  const preview: CsvPreviewRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rawDate = mapping.dateCol ? row[mapping.dateCol] ?? "" : "";
    const parsedDate = parseCsvDate(rawDate, mapping.dateFormat);

    const note = (
      (mapping.noteCol ? row[mapping.noteCol] : "") || "Imported entry"
    )
      .trim()
      .replace(/\s+/g, " ");

    // Determine type & amount cleanly (no operator-precedence bugs)
    const debitVal = mapping.debitCol ? parseNumericCell(row[mapping.debitCol]) : null;
    const creditVal = mapping.creditCol ? parseNumericCell(row[mapping.creditCol]) : null;
    const amountVal = mapping.amountCol ? parseNumericCell(row[mapping.amountCol]) : null;
    const rawType = (mapping.typeCol ? row[mapping.typeCol] ?? "" : "").trim().toLowerCase();

    let type: "income" | "expense" = "expense";
    let majorAmount: number | null = null;

    if (debitVal !== null && Math.abs(debitVal) > 0) {
      type = "expense";
      majorAmount = Math.abs(debitVal);
    } else if (creditVal !== null && Math.abs(creditVal) > 0) {
      type = "income";
      majorAmount = Math.abs(creditVal);
    } else if (amountVal !== null && amountVal !== 0) {
      majorAmount = Math.abs(amountVal);
      if (
        rawType.includes("inc") ||
        rawType === "cr" ||
        rawType.includes("credit")
      ) {
        type = "income";
      } else if (
        rawType.includes("exp") ||
        rawType === "dr" ||
        rawType.includes("debit") ||
        amountVal < 0
      ) {
        type = "expense";
      } else {
        type = "expense";
      }
    }

    const amountMinor = majorAmount !== null ? toMinorUnits(majorAmount) : 0;

    // Match category
    const rawCat = (mapping.categoryCol ? row[mapping.categoryCol] ?? "" : "")
      .trim()
      .toLowerCase();
    const matchedCat =
      (rawCat
        ? categories.find(
            (c) => !c.archived && c.type === type && c.name.toLowerCase().includes(rawCat)
          )
        : undefined) ??
      categories.find(
        (c) => c.id === (type === "income" ? "cat-other-inc" : "cat-other-exp")
      ) ??
      categories[0];

    if (!parsedDate) {
      preview.push({
        rowIndex: i + 1,
        status: "invalid",
        reason: `Unrecognized date "${rawDate || "(empty)"}"`,
        date: rawDate,
        type,
        amountMinor,
        note,
        categoryId: matchedCat?.id ?? "cat-other-exp",
        categoryName: matchedCat?.name ?? "Other",
      });
      continue;
    }

    if (amountMinor <= 0) {
      preview.push({
        rowIndex: i + 1,
        status: "invalid",
        reason: "Missing or zero amount",
        date: parsedDate,
        type,
        amountMinor: 0,
        note,
        categoryId: matchedCat?.id ?? "cat-other-exp",
        categoryName: matchedCat?.name ?? "Other",
      });
      continue;
    }

    const sig = `${parsedDate}|${amountMinor}|${note.toLowerCase()}`;
    if (existingSignatures.has(sig)) {
      preview.push({
        rowIndex: i + 1,
        status: "duplicate",
        reason: "Already exists in ledger",
        date: parsedDate,
        type,
        amountMinor,
        note,
        categoryId: matchedCat?.id ?? "cat-other-exp",
        categoryName: matchedCat?.name ?? "Other",
      });
      continue;
    }

    existingSignatures.add(sig);
    preview.push({
      rowIndex: i + 1,
      status: "valid",
      date: parsedDate,
      type,
      amountMinor,
      note,
      categoryId: matchedCat?.id ?? "cat-other-exp",
      categoryName: matchedCat?.name ?? "Other",
    });
  }

  return preview;
}
