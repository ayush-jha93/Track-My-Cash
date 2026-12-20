import {
  format,
  getDaysInMonth,
  subDays,
  subMonths,
  addMonths,
  differenceInCalendarDays,
} from "date-fns";

/**
 * Parse a "YYYY-MM-DD" string strictly in LOCAL timezone.
 * Avoids `new Date("YYYY-MM-DD")` UTC bug at month boundaries.
 */
export function parseLocalDate(ymd: string): Date {
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return new Date();
  }
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function toYMD(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function todayYMD(): string {
  return toYMD(new Date());
}

export function toMonthKey(date: Date): string {
  return format(date, "yyyy-MM");
}

export function monthKeyFromYMD(ymd: string): string {
  return ymd.slice(0, 7);
}

export function currentMonthKey(refDate: Date = new Date()): string {
  return toMonthKey(refDate);
}

export function isInMonth(ymd: string, targetMonthKey: string): boolean {
  return monthKeyFromYMD(ymd) === targetMonthKey;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return format(new Date(y, m - 1, 1), "MMMM yyyy");
}

export function formatShortMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  return format(new Date(y, m - 1, 1), "MMM");
}

export function formatDisplayDate(ymd: string): string {
  const d = parseLocalDate(ymd);
  const today = parseLocalDate(todayYMD());
  const diff = differenceInCalendarDays(today, d);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return format(d, "dd MMM yyyy");
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const base = new Date(y, m - 1, 1);
  return toMonthKey(delta >= 0 ? addMonths(base, delta) : subMonths(base, Math.abs(delta)));
}

export function getLastNMonthKeys(count: number, refMonthKey: string = currentMonthKey()): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    keys.push(shiftMonthKey(refMonthKey, -i));
  }
  return keys;
}

/**
 * Days left in the current month INCLUDING today (minimum 1).
 */
export function daysLeftInMonth(refDate: Date = new Date()): number {
  const total = getDaysInMonth(refDate);
  const dayOfMonth = refDate.getDate();
  return Math.max(1, total - dayOfMonth + 1);
}

export function getLastNDaysYMDs(days: number, refDate: Date = new Date()): string[] {
  const list: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    list.push(toYMD(subDays(refDate, i)));
  }
  return list;
}
