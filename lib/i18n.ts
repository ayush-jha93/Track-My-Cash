export type AppLocale = "en" | "hi";

const DICT = {
  en: {
    brandSub: "Personal Ledger",
    nav: {
      dashboard: "Overview",
      transactions: "Transactions",
      budgets: "Budgets",
      jars: "Money Jars",
      loans: "Loans & Splits",
      radar: "Radar & Streaks",
      settings: "Settings",
    },
    quickCommand: "Quick command...",
    privacyBlur: "Privacy Blur",
    appearance: "Appearance",
    safeToSpend: "Safe to spend today",
    netWorth: "Net Worth",
    income: "Income",
    expenses: "Expenses",
    netCashflow: "Net Cashflow",
    quickAdd: "Quick Add",
  },
  hi: {
    brandSub: "पर्सनल हिसाब",
    nav: {
      dashboard: "ओवरव्यू",
      transactions: "लेन-देन",
      budgets: "बजट",
      jars: "मनी जार्स",
      loans: "लोन व स्प्लिट",
      radar: "रडार व स्ट्रीक्स",
      settings: "सेटिंग्स",
    },
    quickCommand: "त्वरित कमांड...",
    privacyBlur: "प्राइवेसी ब्लर",
    appearance: "थीम",
    safeToSpend: "आज खर्च करने योग्य",
    netWorth: "कुल संपत्ति",
    income: "आय",
    expenses: "खर्च",
    netCashflow: "नेट बचत",
    quickAdd: "त्वरित जोड़ें",
  },
} as const;

export function getCopy(locale?: AppLocale) {
  return DICT[locale === "hi" ? "hi" : "en"];
}
