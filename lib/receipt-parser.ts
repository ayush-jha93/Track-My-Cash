import { toMinorUnits } from "./money";

export interface ReceiptParseResult {
  merchant: string;
  amountMinor: number | null;
  rawLines: string[];
}

const TOTAL_KEYWORDS = [
  "grand total",
  "net payable",
  "amount payable",
  "total payable",
  "amount due",
  "total amount",
  "bill total",
  "total",
  "payable",
];

/**
 * Extract merchant name & total amount (in minor units) from raw OCR receipt text.
 */
export function parseReceiptText(rawText: string): ReceiptParseResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  // 1. Merchant: first clean alphabetic line near the top
  const merchantLine =
    lines.slice(0, 5).find((l) => {
      const letters = (l.match(/[a-zA-Z]/g) ?? []).length;
      return letters >= 3 && !/^(tax|gst|invoice|receipt|date|bill\s*no|cash\s*memo)/i.test(l);
    }) ?? "Scanned Receipt";

  const merchant = merchantLine.replace(/[^a-zA-Z0-9\s&'.-]/g, "").trim().slice(0, 60) || "Scanned Receipt";

  // 2. Find amount on a line matching total keywords (prefer bottom-most match)
  const extractAmounts = (line: string): number[] => {
    const regex = /(?:₹|Rs\.?|INR|\$|€|£)?\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi;
    const nums: number[] = [];
    for (const match of line.matchAll(regex)) {
      const cleaned = match[1]?.replace(/,/g, "");
      const n = Number(cleaned);
      if (Number.isFinite(n) && n > 0 && n < 10_000_000) {
        nums.push(n);
      }
    }
    return nums;
  };

  let bestAmount: number | null = null;

  for (let i = lines.length - 1; i >= 0; i--) {
    const lower = lines[i].toLowerCase();
    if (TOTAL_KEYWORDS.some((kw) => lower.includes(kw)) && !lower.includes("subtotal")) {
      const nums = extractAmounts(lines[i]);
      if (nums.length > 0) {
        bestAmount = nums[nums.length - 1];
        break;
      }
    }
  }

  // Fallback: largest reasonable decimal amount in receipt
  if (bestAmount === null) {
    const allNums: number[] = [];
    for (const line of lines) {
      allNums.push(...extractAmounts(line));
    }
    if (allNums.length > 0) {
      bestAmount = Math.max(...allNums);
    }
  }

  return {
    merchant,
    amountMinor: bestAmount !== null ? toMinorUnits(bestAmount) : null,
    rawLines: lines,
  };
}
