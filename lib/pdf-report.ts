import { jsPDF } from "jspdf";
import type { AccountRecord, CategoryRecord, TransactionRecord } from "./db";
import { formatMonthLabel, isInMonth } from "./dates";
import { formatMoney, type CurrencyCode } from "./money";
import { buildCategoryBreakdown } from "./finance-engine";

export function exportMonthlyPdfReport(params: {
  monthKey: string;
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  accounts: AccountRecord[];
  currency: CurrencyCode;
}) {
  const { monthKey, transactions, categories, accounts, currency } = params;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const monthTxns = transactions.filter((t) => !t.deletedAt && isInMonth(t.date, monthKey));

  const incomeMinor = monthTxns
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + t.amountMinor, 0);
  const expenseMinor = monthTxns
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + t.amountMinor, 0);
  const netMinor = incomeMinor - expenseMinor;
  const fmt = (minor: number) =>
    formatMoney(minor, currency, { hideDecimalsIfWhole: true }).replace(/₹/g, "INR ");

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(20, 83, 60);
  doc.text("Track My Cash", 44, 52);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(100, 96, 88);
  doc.text(`Monthly Financial Statement — ${formatMonthLabel(monthKey)}`, 44, 72);

  // Summary strip
  doc.setDrawColor(230, 225, 215);
  doc.setFillColor(250, 248, 245);
  doc.roundedRect(44, 92, 507, 64, 8, 8, "FD");

  doc.setFontSize(9);
  doc.setTextColor(110, 105, 96);
  doc.text("TOTAL INCOME", 64, 114);
  doc.text("TOTAL EXPENSES", 230, 114);
  doc.text("NET SAVINGS", 400, 114);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(21, 122, 78);
  doc.text(fmt(incomeMinor), 64, 138);
  doc.setTextColor(194, 65, 12);
  doc.text(fmt(expenseMinor), 230, 138);
  doc.setTextColor(23, 22, 20);
  doc.text(fmt(netMinor), 400, 138);

  // Category Breakdown
  let y = 186;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(23, 22, 20);
  doc.text("Top Expense Categories", 44, y);
  y += 18;

  const breakdown = buildCategoryBreakdown(monthTxns, categories, monthKey);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  if (breakdown.length === 0) {
    doc.setTextColor(110, 105, 96);
    doc.text("No expenses recorded in this month.", 44, y);
    y += 18;
  } else {
    for (const item of breakdown.slice(0, 8)) {
      doc.setTextColor(23, 22, 20);
      doc.text(`${item.name} (${item.share}%)`, 44, y);
      doc.text(fmt(item.amountMinor), 550, y, { align: "right" });
      y += 16;
    }
  }

  // Transactions Table
  y += 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(23, 22, 20);
  doc.text(`Transactions (${monthTxns.length})`, 44, y);
  y += 18;

  doc.setFontSize(9);
  doc.setTextColor(110, 105, 96);
  doc.text("DATE", 44, y);
  doc.text("DESCRIPTION", 118, y);
  doc.text("CATEGORY", 300, y);
  doc.text("ACCOUNT", 405, y);
  doc.text("AMOUNT", 550, y, { align: "right" });
  y += 8;
  doc.line(44, y, 551, y);
  y += 14;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  for (const t of monthTxns) {
    if (y > 780) {
      doc.addPage();
      y = 52;
    }
    const cat = categories.find((c) => c.id === t.categoryId)?.name ?? t.type;
    const acc = accounts.find((a) => a.id === t.accountId)?.name ?? "";
    doc.setTextColor(80, 76, 70);
    doc.text(t.date, 44, y);
    doc.setTextColor(23, 22, 20);
    doc.text((t.note || cat).slice(0, 30), 118, y);
    doc.setTextColor(100, 96, 88);
    doc.text(cat.slice(0, 18), 300, y);
    doc.text(acc.slice(0, 14), 405, y);
    doc.setTextColor(t.type === "income" ? 21 : 23, t.type === "income" ? 122 : 22, t.type === "income" ? 78 : 20);
    const signed = t.type === "expense" ? -t.amountMinor : t.amountMinor;
    doc.text(fmt(signed), 550, y, { align: "right" });
    y += 16;
  }

  doc.save(`track-my-cash-${monthKey}.pdf`);
}
