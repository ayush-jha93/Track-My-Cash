import type { LoanRecord } from "./db";

export interface AmortizationRow {
  month: number;
  emiMinor: number;
  interestMinor: number;
  principalMinor: number;
  closingBalanceMinor: number;
}

/**
 * Standard reducing-balance EMI formula in integer minor units.
 */
export function calculateEmiMinor(
  principalMinor: number,
  annualRatePct: number,
  tenureMonths: number
): number {
  if (principalMinor <= 0 || tenureMonths <= 0) return 0;
  if (annualRatePct <= 0) {
    return Math.round(principalMinor / tenureMonths);
  }
  const r = annualRatePct / 12 / 100;
  const factor = Math.pow(1 + r, tenureMonths);
  return Math.round((principalMinor * r * factor) / (factor - 1));
}

/**
 * Generates the month-by-month amortization schedule for a loan.
 */
export function generateAmortizationSchedule(
  loan: Pick<
    LoanRecord,
    "principalMinor" | "emiMinor" | "interestRatePct" | "tenureMonths"
  >,
  extraMonthlyMinor = 0
): AmortizationRow[] {
  const rows: AmortizationRow[] = [];
  let balance = loan.principalMinor;
  const monthlyRate = loan.interestRatePct / 12 / 100;
  const baseEmi =
    loan.emiMinor > 0
      ? loan.emiMinor
      : calculateEmiMinor(loan.principalMinor, loan.interestRatePct, loan.tenureMonths);

  const maxMonths = Math.max(loan.tenureMonths * 2, 360);

  for (let month = 1; month <= maxMonths && balance > 0; month++) {
    const interestMinor = Math.round(balance * monthlyRate);
    let payment = baseEmi + Math.max(0, extraMonthlyMinor);
    let principalMinor = payment - interestMinor;

    // Guard against negative amortization if EMI < monthly interest
    if (principalMinor <= 0) {
      principalMinor = Math.min(balance, Math.round(loan.principalMinor / Math.max(1, loan.tenureMonths)));
      payment = interestMinor + principalMinor;
    }

    if (principalMinor >= balance) {
      principalMinor = balance;
      payment = principalMinor + interestMinor;
      balance = 0;
    } else {
      balance -= principalMinor;
    }

    rows.push({
      month,
      emiMinor: payment,
      interestMinor,
      principalMinor,
      closingBalanceMinor: balance,
    });
  }

  return rows;
}

/**
 * Returns the exact principal & interest split for the next EMI installment of a loan.
 */
export function getNextEmiBreakdown(loan: LoanRecord): {
  interestMinor: number;
  principalMinor: number;
  totalMinor: number;
} {
  const remaining = Math.max(0, loan.principalMinor - loan.paidMinor);
  if (remaining === 0) {
    return { interestMinor: 0, principalMinor: 0, totalMinor: 0 };
  }
  const monthlyRate = loan.interestRatePct / 12 / 100;
  const interestMinor = Math.round(remaining * monthlyRate);
  const rawPrincipal = Math.max(0, loan.emiMinor - interestMinor);
  const principalMinor = Math.min(remaining, rawPrincipal > 0 ? rawPrincipal : remaining);
  return {
    interestMinor,
    principalMinor,
    totalMinor: interestMinor + principalMinor,
  };
}

/**
 * Simulates paying an extra monthly amount toward principal.
 */
export function simulateLoanPrepayment(
  loan: LoanRecord,
  extraMonthlyMinor: number
): {
  monthsSaved: number;
  interestSavedMinor: number;
  baselineMonths: number;
  newMonths: number;
} {
  const remainingPrincipal = Math.max(0, loan.principalMinor - loan.paidMinor);
  const remainingTenure = Math.max(1, loan.tenureMonths - loan.paidMonths);

  const baseSchedule = generateAmortizationSchedule(
    {
      principalMinor: remainingPrincipal,
      emiMinor: loan.emiMinor,
      interestRatePct: loan.interestRatePct,
      tenureMonths: remainingTenure,
    },
    0
  );

  const accelSchedule = generateAmortizationSchedule(
    {
      principalMinor: remainingPrincipal,
      emiMinor: loan.emiMinor,
      interestRatePct: loan.interestRatePct,
      tenureMonths: remainingTenure,
    },
    Math.max(0, extraMonthlyMinor)
  );

  const baseInterest = baseSchedule.reduce((s, r) => s + r.interestMinor, 0);
  const accelInterest = accelSchedule.reduce((s, r) => s + r.interestMinor, 0);

  return {
    monthsSaved: Math.max(0, baseSchedule.length - accelSchedule.length),
    interestSavedMinor: Math.max(0, baseInterest - accelInterest),
    baselineMonths: baseSchedule.length,
    newMonths: accelSchedule.length,
  };
}
