import type { CurrencyCode } from "./money";

export interface FxRatesSnapshot {
  base: CurrencyCode;
  date: string;
  rates: Record<CurrencyCode, number>;
  source: "frankfurter" | "fallback";
}

// Approximate fallback rates relative to 1 USD (used only when offline & no cache exists)
const FALLBACK_USD_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  INR: 85.0,
  EUR: 0.92,
  GBP: 0.79,
};

const FX_STORAGE_KEY = "tmc-fx-rates-v1";

export function buildFallbackRates(base: CurrencyCode): FxRatesSnapshot {
  const basePerUsd = FALLBACK_USD_RATES[base] || 1;
  const rates = {} as Record<CurrencyCode, number>;
  (Object.keys(FALLBACK_USD_RATES) as CurrencyCode[]).forEach((code) => {
    rates[code] = FALLBACK_USD_RATES[code] / basePerUsd;
  });
  return {
    base,
    date: "offline-default",
    rates,
    source: "fallback",
  };
}

/**
 * Convert an integer minor-unit amount from one currency to another using a rates snapshot.
 */
export function convertMinorUnits(
  amountMinor: number,
  from: CurrencyCode,
  to: CurrencyCode,
  snapshot: FxRatesSnapshot
): number {
  if (from === to || amountMinor === 0) return amountMinor;
  const rateFrom = snapshot.rates[from];
  const rateTo = snapshot.rates[to];
  if (!rateFrom || !rateTo) return amountMinor;
  // Convert from -> snapshot.base -> to
  const inBase = amountMinor / rateFrom;
  return Math.round(inBase * rateTo);
}

export function getCachedFxRates(base: CurrencyCode): FxRatesSnapshot {
  if (typeof window === "undefined") return buildFallbackRates(base);
  try {
    const raw = window.localStorage.getItem(FX_STORAGE_KEY);
    if (!raw) return buildFallbackRates(base);
    const parsed = JSON.parse(raw) as FxRatesSnapshot;
    if (parsed && parsed.base === base && parsed.rates) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return buildFallbackRates(base);
}

/**
 * Fetches daily FX rates from the free, open-source Frankfurter API (no API key needed).
 * Caches in localStorage for offline use.
 */
export async function fetchLiveFxRates(base: CurrencyCode): Promise<FxRatesSnapshot> {
  const targets = (["INR", "USD", "EUR", "GBP"] as CurrencyCode[])
    .filter((c) => c !== base)
    .join(",");

  try {
    const res = await fetch(
      `https://api.frankfurter.app/latest?from=${base}&to=${targets}`,
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error("FX fetch failed");
    const data = (await res.json()) as {
      date: string;
      rates: Partial<Record<CurrencyCode, number>>;
    };
    const rates: Record<CurrencyCode, number> = {
      ...buildFallbackRates(base).rates,
      ...data.rates,
      [base]: 1,
    };
    const snapshot: FxRatesSnapshot = {
      base,
      date: data.date,
      rates,
      source: "frankfurter",
    };
    if (typeof window !== "undefined") {
      window.localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(snapshot));
    }
    return snapshot;
  } catch {
    return getCachedFxRates(base);
  }
}
