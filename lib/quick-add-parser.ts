import { subDays } from "date-fns";
import { toYMD } from "./dates";
import { toMinorUnits } from "./money";
import type { TxnType } from "./schemas";

export interface QuickAddParsed {
  type: TxnType;
  amountMinor: number;
  note: string;
  suggestedCategoryName: string;
  date: string;
  tags: string[];
  confidence: "high" | "low";
}

const CATEGORY_KEYWORDS: Array<{ category: string; type: TxnType; words: string[] }> = [
  {
    category: "Food & Dining",
    type: "expense",
    words: [
      "chai",
      "coffee",
      "tea",
      "swiggy",
      "zomato",
      "food",
      "lunch",
      "dinner",
      "breakfast",
      "snack",
      "pizza",
      "burger",
      "cafe",
      "restaurant",
      "groceries",
      "blinkit",
      "zepto",
      "bigbasket",
      "milk",
    ],
  },
  {
    category: "Transport",
    type: "expense",
    words: [
      "uber",
      "ola",
      "rapido",
      "metro",
      "bus",
      "auto",
      "cab",
      "taxi",
      "petrol",
      "diesel",
      "fuel",
      "parking",
      "flight",
      "train",
      "irctc",
    ],
  },
  {
    category: "Housing & Rent",
    type: "expense",
    words: ["rent", "electricity", "water", "gas", "wifi", "broadband", "maintenance", "maid"],
  },
  {
    category: "Subscriptions",
    type: "expense",
    words: [
      "netflix",
      "spotify",
      "youtube",
      "prime",
      "hotstar",
      "icloud",
      "chatgpt",
      "claude",
      "notion",
      "gym",
      "subscription",
    ],
  },
  {
    category: "Shopping",
    type: "expense",
    words: ["amazon", "flipkart", "myntra", "clothes", "shoes", "shopping", "mall", "electronics"],
  },
  {
    category: "Health",
    type: "expense",
    words: ["doctor", "pharmacy", "medicine", "hospital", "clinic", "health", "dental"],
  },
  {
    category: "Bills & Utilities",
    type: "expense",
    words: ["bill", "recharge", "jio", "airtel", "mobile", "insurance", "emi"],
  },
  {
    category: "Entertainment",
    type: "expense",
    words: ["movie", "bookmyshow", "concert", "game", "party", "outing"],
  },
  {
    category: "Salary",
    type: "income",
    words: ["salary", "payroll", "stipend", "bonus"],
  },
  {
    category: "Freelance",
    type: "income",
    words: ["freelance", "client", "invoice", "consulting", "project"],
  },
  {
    category: "Investments",
    type: "income",
    words: ["dividend", "interest", "returns", "profit", "refund", "cashback"],
  },
];

/**
 * Parse natural-language transaction strings like:
 * - "chai 40"
 * - "swiggy 450 yesterday #office"
 * - "+85000 salary"
 * - "uber 230 2 days ago"
 */
export function parseQuickAdd(input: string, refDate: Date = new Date()): QuickAddParsed | null {
  const raw = input.trim();
  if (!raw) return null;

  let working = raw;

  // 1. Extract #tags
  const tags: string[] = [];
  working = working.replace(/#([a-zA-Z0-9_-]+)/g, (_, tag: string) => {
    tags.push(tag.toLowerCase());
    return "";
  });

  // 2. Extract relative date phrases
  let date = toYMD(refDate);
  if (/\byesterday\b/i.test(working)) {
    date = toYMD(subDays(refDate, 1));
    working = working.replace(/\byesterday\b/i, "");
  } else if (/\btoday\b/i.test(working)) {
    date = toYMD(refDate);
    working = working.replace(/\btoday\b/i, "");
  } else {
    const daysAgoMatch = working.match(/\b(\d+)\s*days?\s*ago\b/i);
    if (daysAgoMatch) {
      const n = Math.min(365, Number(daysAgoMatch[1]));
      date = toYMD(subDays(refDate, n));
      working = working.replace(daysAgoMatch[0], "");
    }
  }

  // 3. Explicit income/expense hints
  let explicitType: TxnType | null = null;
  if (/\b(income|received|credited|earned)\b/i.test(working)) {
    explicitType = "income";
    working = working.replace(/\b(income|received|credited|earned)\b/i, "");
  } else if (/\b(expense|spent|paid)\b/i.test(working)) {
    explicitType = "expense";
    working = working.replace(/\b(expense|spent|paid)\b/i, "");
  }

  // 4. Extract amount (supports optional +, -, ₹, $, k suffix like 1.5k)
  const amountMatch = working.match(/([+-])?\s*[₹$€£]?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(k)?\b/i);
  if (!amountMatch) {
    return null;
  }

  const sign = amountMatch[1];
  let numeric = Number(amountMatch[2].replace(/,/g, ""));
  if (amountMatch[3]?.toLowerCase() === "k") {
    numeric *= 1000;
  }
  const amountMinor = toMinorUnits(numeric);
  if (amountMinor <= 0) return null;

  if (sign === "+") explicitType = "income";
  if (sign === "-") explicitType = "expense";

  working = working.replace(amountMatch[0], "").replace(/\s+/g, " ").trim();

  // 5. Match category keywords
  const lower = working.toLowerCase();
  let matchedCategory = explicitType === "income" ? "Other Income" : "Other";
  let matchedType: TxnType = explicitType ?? "expense";

  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.words.some((w) => lower.includes(w))) {
      matchedCategory = rule.category;
      if (!explicitType) matchedType = rule.type;
      break;
    }
  }

  // Clean title-case note
  const note = working
    ? working.charAt(0).toUpperCase() + working.slice(1)
    : matchedCategory;

  return {
    type: matchedType,
    amountMinor,
    note,
    suggestedCategoryName: matchedCategory,
    date,
    tags,
    confidence: working.length > 0 ? "high" : "low",
  };
}
