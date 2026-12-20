# Track My Cash

A calm, local-first personal finance tracker built with Next.js 16, React 19, TypeScript, Tailwind CSS v4, Dexie (IndexedDB), Recharts, and Framer Motion.

All financial data stays private on your device with offline PWA support, full JSON backup/restore, and zero required backend setup.

## Features

- **Safe-to-Spend Today**: Daily spending allowance from monthly budget, current spend, upcoming bills, and remaining days (with automatic Month Closed view for past months).
- **3-Second Quick Add & Receipt OCR**: Natural-language parser (`"chai 40 yesterday #office"`, `"+85k salary"`) plus lazy-loaded on-device receipt scanning (`tesseract.js`).
- **Multi-Account & Live FX**: Bank, UPI, Credit Card, Cash, and Savings accounts in native currencies (`INR`, `USD`, `EUR`, `GBP`) converted into base Net Worth via cached Frankfurter FX rates.
- **Category Budgets & Rollover**: Monthly caps with 3-month unspent rollover, 80%/100% alerts, and side-by-side Month Compare.
- **Recurring Rules & Subscription Radar**: Auto-posted recurring transactions, manual "Due to Confirm" inbox, yearly subscription burn rate, 9-week Spending Streaks heatmap, and shareable Monthly Story PNG export.
- **Money Jars & Round-Ups**: Animated savings envelopes backed by real account transfers and optional spare-change round-ups.
- **Loans, EMIs & Split Expenses**: Reducing-balance EMI amortization, interactive Prepayment Simulator, ledger-linked Split Expenses, and Settle-Up suggestions.
- **CSV Import Wizard, PDF Reports & JSON Backup**: 3-step bank statement CSV mapper (HDFC, SBI, ICICI date formats), A4 PDF monthly statements, full JSON backup/restore (Merge or Replace), Undo/Trash, Command Palette (`Cmd/Ctrl + K`), Privacy Blur, and EN/HI language toggle.

## Project Structure

```text
├── app/                # Next.js App Router layout, styles, icons, entry page
├── components/         # Shared UI shell, logo, command palette, modal, shadcn/ui
├── features/           # Domain views (dashboard, transactions, budgets, jars, loans, radar, settings)
├── hooks/              # Reactive Dexie queries and CRUD mutations
├── lib/                # Pure finance engines (money, dates, recurring, amortization, fx, backup, csv, pdf, ocr)
├── public/             # Brand mark, PWA manifest, maskable icons, offline service worker
└── tests/              # Vitest unit test suite
```

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Quality Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Deploy to Vercel

1. Push this repository to GitHub (no environment variables required).
2. Import the repository in [Vercel](https://vercel.com/new) — Next.js 16 is auto-detected.
3. Click **Deploy**.
