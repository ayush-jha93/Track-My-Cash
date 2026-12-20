export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP";

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; locale: string; label: string }
> = {
  INR: { symbol: "₹", locale: "en-IN", label: "Indian Rupee (₹)" },
  USD: { symbol: "$", locale: "en-US", label: "US Dollar ($)" },
  EUR: { symbol: "€", locale: "de-DE", label: "Euro (€)" },
  GBP: { symbol: "£", locale: "en-GB", label: "British Pound (£)" },
};

/**
 * Convert a major-unit number or numeric string (e.g. 187.50) to integer minor units (18750).
 * Eliminates IEEE-754 floating-point drift across all calculations.
 */
export function toMinorUnits(value: number | string): number {
  const num = typeof value === "string" ? Number(value.replace(/,/g, "").trim()) : value;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer minor units back to major units for input display.
 */
export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return minor / 100;
}

/**
 * Format integer minor units into localized currency string.
 */
export function formatMoney(
  minor: number,
  currency: CurrencyCode = "INR",
  options?: { compact?: boolean; showSign?: boolean; hideDecimalsIfWhole?: boolean }
): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.INR;
  const amount = fromMinorUnits(minor);
  const absAmount = Math.abs(amount);
  const isWhole = minor % 100 === 0;

  const formatted = new Intl.NumberFormat(meta.locale, {
    style: "currency",
    currency,
    notation: options?.compact ? "compact" : "standard",
    maximumFractionDigits: options?.compact
      ? 1
      : options?.hideDecimalsIfWhole && isWhole
        ? 0
        : 2,
    minimumFractionDigits: options?.compact
      ? 0
      : options?.hideDecimalsIfWhole && isWhole
        ? 0
        : 2,
  }).format(absAmount);

  if (minor < 0) return `-${formatted}`;
  if (options?.showSign && minor > 0) return `+${formatted}`;
  return formatted;
}

/**
 * Calculate virtual round-up savings for an expense in minor units.
 * Example: ₹187 (18700) with step ₹100 (10000) => ₹13 (1300).
 */
export function calcRoundUpMinor(expenseMinor: number, stepMinor = 10000): number {
  if (expenseMinor <= 0 || stepMinor <= 0) return 0;
  const remainder = expenseMinor % stepMinor;
  if (remainder === 0) return 0;
  return stepMinor - remainder;
}
