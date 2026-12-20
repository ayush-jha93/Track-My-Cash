"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Landmark,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ModalShell } from "@/components/modal-shell";
import { MoneyDisplay } from "@/components/money-display";
import type {
  AccountRecord,
  AppSettingsRecord,
  LoanRecord,
  SplitExpenseRecord,
} from "@/lib/db";
import {
  buildSettlementSuggestions,
  calculateLoanProgress,
  calculateSplitBalances,
} from "@/lib/finance-engine";
import {
  getNextEmiBreakdown,
  simulateLoanPrepayment,
} from "@/lib/amortization";
import { toMinorUnits } from "@/lib/money";
import { todayYMD } from "@/lib/dates";
import {
  addSplitExpense,
  deleteLoan,
  deleteSplitExpense,
  recordEmiPayment,
  toggleSplitParticipantSettled,
  upsertLoan,
} from "@/hooks/use-finance-data";
import { cn } from "@/lib/utils";

interface LoansAndSplitsViewProps {
  accounts: AccountRecord[];
  loans: LoanRecord[];
  splits: SplitExpenseRecord[];
  settings: AppSettingsRecord;
}

export function LoansAndSplitsView({
  accounts,
  loans,
  splits,
  settings,
}: LoansAndSplitsViewProps) {
  const currency = settings.currency;
  const [section, setSection] = useState<"loans" | "splits">("loans");

  // Loan modal state
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [loanName, setLoanName] = useState("");
  const [lender, setLender] = useState("");
  const [principal, setPrincipal] = useState("");
  const [paidSoFar, setPaidSoFar] = useState("0");
  const [emi, setEmi] = useState("");
  const [interest, setInterest] = useState("9.5");
  const [dueDay, setDueDay] = useState("5");
  const [tenure, setTenure] = useState("24");
  const [paidMonths, setPaidMonths] = useState("0");

  // Split modal state
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitTitle, setSplitTitle] = useState("");
  const [splitTotal, setSplitTotal] = useState("");
  const [splitPaidBy, setSplitPaidBy] = useState("You");
  const [splitPeopleRaw, setSplitPeopleRaw] = useState("You, ");
  const [splitDate, setSplitDate] = useState(todayYMD());
  const [splitLinkLedger, setSplitLinkLedger] = useState(true);
  const [prepayLoan, setPrepayLoan] = useState<LoanRecord | null>(null);
  const [extraMonthlyInput, setExtraMonthlyInput] = useState("2000");

  const loanTotals = useMemo(() => {
    let remainingMinor = 0;
    let monthlyEmiMinor = 0;
    for (const l of loans) {
      const p = calculateLoanProgress(l);
      remainingMinor += p.remainingMinor;
      if (p.remainingMinor > 0) monthlyEmiMinor += l.emiMinor;
    }
    return { remainingMinor, monthlyEmiMinor };
  }, [loans]);

  const splitSummary = useMemo(() => calculateSplitBalances(splits), [splits]);
  const settlementSuggestions = useMemo(
    () => buildSettlementSuggestions(splits),
    [splits]
  );

  async function handleAddLoan(e: React.FormEvent) {
    e.preventDefault();
    const principalMinor = toMinorUnits(principal);
    const emiMinor = toMinorUnits(emi);
    if (!loanName.trim() || principalMinor <= 0 || emiMinor <= 0) return;

    await upsertLoan({
      name: loanName.trim(),
      lender: lender.trim() || "Bank / Lender",
      principalMinor,
      paidMinor: Math.min(principalMinor, toMinorUnits(paidSoFar)),
      emiMinor,
      interestRatePct: Math.max(0, Number(interest) || 0),
      dueDayOfMonth: Math.min(28, Math.max(1, Number(dueDay) || 5)),
      tenureMonths: Math.max(1, Number(tenure) || 12),
      paidMonths: Math.max(0, Number(paidMonths) || 0),
    });

    setLoanName("");
    setLender("");
    setPrincipal("");
    setPaidSoFar("0");
    setEmi("");
    setLoanModalOpen(false);
  }

  async function handleAddSplit(e: React.FormEvent) {
    e.preventDefault();
    const totalMinor = toMinorUnits(splitTotal);
    const names = splitPeopleRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!splitTitle.trim() || totalMinor <= 0 || names.length < 2) return;

    const baseShare = Math.floor(totalMinor / names.length);
    let remainder = totalMinor - baseShare * names.length;
    const payerLower = splitPaidBy.trim().toLowerCase();

    const participants = names.map((name) => {
      const shareMinor = baseShare + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      return {
        name,
        shareMinor,
        settled: name.toLowerCase() === payerLower,
      };
    });

    await addSplitExpense(
      {
        title: splitTitle.trim(),
        totalMinor,
        paidBy: splitPaidBy.trim() || "You",
        participants,
        date: splitDate,
      },
      splitLinkLedger ? accounts[0]?.id ?? "acc-bank" : undefined
    );

    setSplitTitle("");
    setSplitTotal("");
    setSplitPeopleRaw("You, ");
    setSplitModalOpen(false);
  }

  return (
    <div className="space-y-6">
      {/* Header + Section Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Obligations & Shared Costs
          </p>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">
            Loans, EMIs & Splits
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-muted p-1">
            <button
              type="button"
              onClick={() => setSection("loans")}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
                section === "loans"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Landmark className="size-3.5" /> Loans & EMIs
            </button>
            <button
              type="button"
              onClick={() => setSection("splits")}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
                section === "splits"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Users className="size-3.5" /> Split Expenses
            </button>
          </div>
          <Button
            onClick={() =>
              section === "loans" ? setLoanModalOpen(true) : setSplitModalOpen(true)
            }
            className="h-9 gap-1.5"
          >
            <Plus className="size-4" />
            {section === "loans" ? "Add Loan" : "New Split"}
          </Button>
        </div>
      </div>

      {section === "loans" ? (
        <div className="space-y-5">
          {/* Loan KPI Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="surface-card p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Remaining Debt
              </p>
              <MoneyDisplay
                minor={loanTotals.remainingMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="mt-2 block font-serif text-3xl text-expense"
              />
            </div>
            <div className="surface-card p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Monthly EMI Commitment
              </p>
              <MoneyDisplay
                minor={loanTotals.monthlyEmiMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="mt-2 block font-serif text-3xl text-foreground"
              />
            </div>
            <div className="surface-card p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Active Loans
              </p>
              <p className="money mt-2 font-serif text-3xl text-foreground">
                {loans.filter((l) => l.paidMinor < l.principalMinor).length}
              </p>
            </div>
          </div>

          {loans.length === 0 ? (
            <div className="surface-card p-10 text-center">
              <CreditCard className="mx-auto mb-3 size-10 text-muted-foreground/60" />
              <h2 className="font-serif text-xl text-foreground">No loans or EMIs tracked</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Track home loans, vehicle EMIs, or no-cost card installments and log monthly payments in 1 click.
              </p>
              <Button onClick={() => setLoanModalOpen(true)} className="mt-5 gap-1.5">
                <Plus className="size-4" /> Add Loan / EMI
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {loans.map((loan) => {
                const { remainingMinor, pctPaid, remainingMonths } =
                  calculateLoanProgress(loan);
                const isPaidOff = remainingMinor === 0;

                return (
                  <div
                    key={loan.id}
                    className="surface-card p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-serif text-lg font-medium text-foreground">
                            {loan.name}
                          </h3>
                          {isPaidOff && (
                            <Badge className="bg-income/15 text-income text-[11px]">
                              Paid off
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {loan.lender} · {loan.interestRatePct}% p.a. · Due {loan.dueDayOfMonth}th
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteLoan(loan.id)}
                        aria-label={`Delete ${loan.name}`}
                        className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between text-xs mb-1.5">
                        <span className="text-muted-foreground">
                          Paid{" "}
                          <MoneyDisplay
                            minor={loan.paidMinor}
                            currency={currency}
                            hideDecimalsIfWhole
                            className="font-medium text-foreground"
                          />{" "}
                          of{" "}
                          <MoneyDisplay
                            minor={loan.principalMinor}
                            currency={currency}
                            hideDecimalsIfWhole
                          />
                        </span>
                        <span className="money font-medium text-primary">{pctPaid}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-500"
                          style={{ width: `${pctPaid}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                      <div className="text-xs text-muted-foreground">
                        <span className="block">
                          EMI:{" "}
                          <MoneyDisplay
                            minor={loan.emiMinor}
                            currency={currency}
                            hideDecimalsIfWhole
                            className="font-semibold text-foreground"
                          />
                          /mo
                          {!isPaidOff && loan.interestRatePct > 0 && (() => {
                            const next = getNextEmiBreakdown(loan);
                            return (
                              <span className="ml-1.5 text-[11px]">
                                (Principal{" "}
                                <MoneyDisplay
                                  minor={next.principalMinor}
                                  currency={currency}
                                  hideDecimalsIfWhole
                                />{" "}
                                + Interest{" "}
                                <MoneyDisplay
                                  minor={next.interestMinor}
                                  currency={currency}
                                  hideDecimalsIfWhole
                                />
                                )
                              </span>
                            );
                          })()}
                        </span>
                        <span>
                          {remainingMonths} of {loan.tenureMonths} months left
                        </span>
                      </div>
                      {!isPaidOff && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPrepayLoan(loan)}
                            className="text-xs"
                          >
                            Prepay Sim
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void recordEmiPayment(
                                loan.id,
                                accounts[0]?.id ?? "acc-bank"
                              )
                            }
                            className="gap-1.5"
                          >
                            <CheckCircle2 className="size-3.5 text-primary" /> Record EMI
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Split Expenses Section */
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="surface-card p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Owed to You
              </p>
              <MoneyDisplay
                minor={splitSummary.owedToYouMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="mt-2 block font-serif text-3xl text-income"
              />
            </div>
            <div className="surface-card p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                You Owe
              </p>
              <MoneyDisplay
                minor={splitSummary.youOweMinor}
                currency={currency}
                hideDecimalsIfWhole
                className="mt-2 block font-serif text-3xl text-expense"
              />
            </div>
          </div>

          {settlementSuggestions.length > 0 && (
            <div className="surface-card p-5 space-y-2.5">
              <h2 className="font-serif text-lg font-medium text-foreground">
                Settle-Up Suggestions
              </h2>
              <div className="flex flex-wrap gap-2">
                {settlementSuggestions.map((s) => (
                  <div
                    key={`${s.from}-${s.to}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3.5 py-2 text-xs"
                  >
                    <span className="font-medium text-foreground">{s.from}</span>
                    <span className="text-muted-foreground">pays</span>
                    <span className="font-medium text-foreground">{s.to}</span>
                    <MoneyDisplay
                      minor={s.amountMinor}
                      currency={currency}
                      hideDecimalsIfWhole
                      className={cn(
                        "font-semibold",
                        s.to === "You" ? "text-income" : "text-expense"
                      )}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {splits.length === 0 ? (
            <div className="surface-card p-10 text-center">
              <Users className="mx-auto mb-3 size-10 text-muted-foreground/60" />
              <h2 className="font-serif text-xl text-foreground">No shared expenses yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Split group dinners, trips, or flatmate rent and track who has settled up.
              </p>
              <Button onClick={() => setSplitModalOpen(true)} className="mt-5 gap-1.5">
                <Plus className="size-4" /> Create Split
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {splits.map((split) => (
                <div key={split.id} className="surface-card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-lg font-medium text-foreground">
                        {split.title}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Paid by <span className="font-medium text-foreground">{split.paidBy}</span> ·{" "}
                        {split.date} · Total{" "}
                        <MoneyDisplay
                          minor={split.totalMinor}
                          currency={currency}
                          hideDecimalsIfWhole
                          className="font-medium text-foreground"
                        />
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteSplitExpense(split.id)}
                      aria-label={`Delete ${split.title}`}
                      className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {split.participants.map((p, idx) => (
                      <button
                        key={`${split.id}-${p.name}-${idx}`}
                        type="button"
                        onClick={() =>
                          void toggleSplitParticipantSettled(
                            split.id,
                            idx,
                            accounts[0]?.id ?? "acc-bank"
                          )
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition-colors",
                          p.settled
                            ? "border-income/30 bg-income/10 text-income"
                            : "border-border bg-background text-foreground hover:bg-muted"
                        )}
                      >
                        <CheckCircle2
                          className={cn(
                            "size-3.5",
                            p.settled ? "text-income" : "text-muted-foreground/40"
                          )}
                        />
                        <span className="font-medium">{p.name}</span>
                        <MoneyDisplay
                          minor={p.shareMinor}
                          currency={currency}
                          hideDecimalsIfWhole
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Loan Modal */}
      <ModalShell
        open={loanModalOpen}
        onClose={() => setLoanModalOpen(false)}
        title="Add Loan or EMI"
        subtitle="Track payoff progress and record monthly EMIs in one click."
      >
        <form onSubmit={handleAddLoan} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="loan-name">Loan / Item Name</Label>
              <Input
                id="loan-name"
                placeholder="Home Loan, Bike EMI..."
                value={loanName}
                onChange={(e) => setLoanName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loan-lender">Lender / Bank</Label>
              <Input
                id="loan-lender"
                placeholder="HDFC, SBI, ICICI..."
                value={lender}
                onChange={(e) => setLender(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="loan-principal">Total Principal ({currency})</Label>
              <Input
                id="loan-principal"
                type="number"
                min="1"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                className="money"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loan-paid">Already Paid ({currency})</Label>
              <Input
                id="loan-paid"
                type="number"
                min="0"
                value={paidSoFar}
                onChange={(e) => setPaidSoFar(e.target.value)}
                className="money"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="loan-emi">Monthly EMI</Label>
              <Input
                id="loan-emi"
                type="number"
                min="1"
                value={emi}
                onChange={(e) => setEmi(e.target.value)}
                className="money"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loan-rate">Rate (%)</Label>
              <Input
                id="loan-rate"
                type="number"
                step="0.1"
                min="0"
                value={interest}
                onChange={(e) => setInterest(e.target.value)}
                className="money"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loan-tenure">Tenure (mo)</Label>
              <Input
                id="loan-tenure"
                type="number"
                min="1"
                value={tenure}
                onChange={(e) => setTenure(e.target.value)}
                className="money"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="loan-due">Due Day</Label>
              <Input
                id="loan-due"
                type="number"
                min="1"
                max="28"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="money"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="loan-paid-mo">EMIs Already Paid (months)</Label>
            <Input
              id="loan-paid-mo"
              type="number"
              min="0"
              value={paidMonths}
              onChange={(e) => setPaidMonths(e.target.value)}
              className="money w-32"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setLoanModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Loan</Button>
          </div>
        </form>
      </ModalShell>

      {/* Add Split Expense Modal */}
      <ModalShell
        open={splitModalOpen}
        onClose={() => setSplitModalOpen(false)}
        title="New Split Expense"
        subtitle="Automatically divides the bill equally in exact minor units."
        size="sm"
      >
        <form onSubmit={handleAddSplit} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="split-title">Expense Title</Label>
            <Input
              id="split-title"
              placeholder="Goa Villa, Dinner, Cab..."
              value={splitTitle}
              onChange={(e) => setSplitTitle(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="split-total">Total Amount ({currency})</Label>
              <Input
                id="split-total"
                type="number"
                min="1"
                value={splitTotal}
                onChange={(e) => setSplitTotal(e.target.value)}
                className="money"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="split-date">Date</Label>
              <Input
                id="split-date"
                type="date"
                value={splitDate}
                onChange={(e) => setSplitDate(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="split-paidby">Paid By</Label>
            <Input
              id="split-paidby"
              value={splitPaidBy}
              onChange={(e) => setSplitPaidBy(e.target.value)}
              placeholder="You"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="split-people">Participants (comma separated)</Label>
            <Input
              id="split-people"
              value={splitPeopleRaw}
              onChange={(e) => setSplitPeopleRaw(e.target.value)}
              placeholder="You, Rohan, Meera"
              required
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={splitLinkLedger}
              onChange={(e) => setSplitLinkLedger(e.target.checked)}
              className="accent-primary"
            />
            Also record bill in ledger (and log reimbursements when settled)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setSplitModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Split Bill</Button>
          </div>
        </form>
      </ModalShell>

      {/* B4: Loan Prepayment Simulator Modal */}
      <ModalShell
        open={Boolean(prepayLoan)}
        onClose={() => setPrepayLoan(null)}
        title={prepayLoan ? `Prepayment Simulator — ${prepayLoan.name}` : "Prepayment Simulator"}
        subtitle="See how much time and interest you save by paying extra each month."
        size="sm"
      >
        {prepayLoan && (() => {
          const sim = simulateLoanPrepayment(prepayLoan, toMinorUnits(extraMonthlyInput));
          return (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="extra-emi">Extra monthly payment ({currency})</Label>
                <Input
                  id="extra-emi"
                  type="number"
                  min="0"
                  value={extraMonthlyInput}
                  onChange={(e) => setExtraMonthlyInput(e.target.value)}
                  className="money"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-muted/30 p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Months Saved
                  </p>
                  <p className="money mt-1 font-serif text-2xl text-primary">
                    {sim.monthsSaved} mo
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {sim.baselineMonths} → {sim.newMonths} months
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/30 p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Interest Saved
                  </p>
                  <MoneyDisplay
                    minor={sim.interestSavedMinor}
                    currency={currency}
                    hideDecimalsIfWhole
                    className="mt-1 block font-serif text-2xl text-income"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setPrepayLoan(null)}>
                  Done
                </Button>
              </div>
            </div>
          );
        })()}
      </ModalShell>
    </div>
  );
}
