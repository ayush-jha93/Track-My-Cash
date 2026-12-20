"use client";

import { formatMoney, type CurrencyCode } from "@/lib/money";
import { cn } from "@/lib/utils";

export function MoneyDisplay({
  minor,
  currency = "INR",
  compact = false,
  showSign = false,
  hideDecimalsIfWhole = false,
  className,
}: {
  minor: number;
  currency?: CurrencyCode;
  compact?: boolean;
  showSign?: boolean;
  hideDecimalsIfWhole?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("money money-value", className)}>
      {formatMoney(minor, currency, {
        compact,
        showSign,
        hideDecimalsIfWhole,
      })}
    </span>
  );
}
