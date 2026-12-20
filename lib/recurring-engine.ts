import { addMonths, addWeeks, addYears } from "date-fns";
import { parseLocalDate, toYMD } from "./dates";
import type { RecurringRuleRecord, TransactionRecord } from "./db";

export function advanceRecurringDate(
  ymd: string,
  frequency: RecurringRuleRecord["frequency"],
  dayOfMonth?: number
): string {
  const current = parseLocalDate(ymd);
  if (frequency === "weekly") {
    return toYMD(addWeeks(current, 1));
  }
  if (frequency === "yearly") {
    return toYMD(addYears(current, 1));
  }
  // Monthly: advance 1 month and clamp to preferred dayOfMonth
  const nextMonth = addMonths(current, 1);
  if (dayOfMonth && dayOfMonth >= 1) {
    const daysInNext = new Date(
      nextMonth.getFullYear(),
      nextMonth.getMonth() + 1,
      0
    ).getDate();
    const clampedDay = Math.min(dayOfMonth, daysInNext);
    return toYMD(new Date(nextMonth.getFullYear(), nextMonth.getMonth(), clampedDay));
  }
  return toYMD(nextMonth);
}

export interface DueOccurrence {
  ruleId: string;
  dueDate: string;
  txnId: string;
  transaction: Omit<TransactionRecord, "createdAt" | "updatedAt">;
}

/**
 * Collects all due occurrences (<= todayYMD) for an active recurring rule.
 * Uses deterministic IDs (`rec-${rule.id}-${dueDate}`) so back-filling never duplicates.
 */
export function collectDueOccurrences(
  rule: RecurringRuleRecord,
  todayYMD: string,
  maxBackfill = 12
): { occurrences: DueOccurrence[]; nextDateAfter: string } {
  if (!rule.active) {
    return { occurrences: [], nextDateAfter: rule.nextDate };
  }

  const occurrences: DueOccurrence[] = [];
  let cursor = rule.nextDate;
  let guard = 0;

  while (cursor <= todayYMD && guard < maxBackfill) {
    const txnId = `rec-${rule.id}-${cursor}`;
    occurrences.push({
      ruleId: rule.id,
      dueDate: cursor,
      txnId,
      transaction: {
        id: txnId,
        type: rule.type,
        amountMinor: rule.amountMinor,
        categoryId: rule.categoryId,
        accountId: rule.accountId,
        note: rule.title,
        date: cursor,
        tags: Array.from(new Set([...rule.tags, "recurring"])),
        isRecurring: true,
        deletedAt: null,
      },
    });
    cursor = advanceRecurringDate(cursor, rule.frequency, rule.dayOfMonth);
    guard++;
  }

  return { occurrences, nextDateAfter: cursor };
}
