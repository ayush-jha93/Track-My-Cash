import { z } from "zod";

export const txnTypeSchema = z.enum(["income", "expense", "transfer"]);
export type TxnType = z.infer<typeof txnTypeSchema>;

export const accountTypeSchema = z.enum(["bank", "cash", "card", "upi", "savings"]);
export type AccountType = z.infer<typeof accountTypeSchema>;

export const currencySchema = z.enum(["INR", "USD", "EUR", "GBP"]);

export const transactionFormSchema = z.object({
  type: txnTypeSchema,
  amount: z
    .string()
    .trim()
    .min(1, "Enter an amount")
    .refine((v) => {
      const n = Number(v.replace(/,/g, ""));
      return Number.isFinite(n) && n > 0;
    }, "Amount must be greater than 0"),
  categoryId: z.string().min(1, "Select a category"),
  accountId: z.string().min(1, "Select an account"),
  toAccountId: z.string().optional(),
  note: z.string().trim().max(180, "Note too long").default(""),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  tags: z.array(z.string().trim().min(1).max(24)).default([]),
  isRecurring: z.boolean().default(false),
});

export type TransactionFormInput = z.infer<typeof transactionFormSchema>;

export const accountFormSchema = z.object({
  name: z.string().trim().min(1, "Account name is required").max(40),
  type: accountTypeSchema,
  initialBalance: z.string().trim().default("0"),
  color: z.string().default("#14533c"),
});

export const goalJarFormSchema = z.object({
  name: z.string().trim().min(1, "Jar name is required").max(40),
  target: z
    .string()
    .trim()
    .refine((v) => Number(v) > 0, "Target must be greater than 0"),
  saved: z
    .string()
    .trim()
    .default("0")
    .refine((v) => Number(v) >= 0, "Saved amount cannot be negative"),
  color: z.string().default("#14533c"),
  deadline: z.string().optional(),
});

export const categoryFormSchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(32),
  type: z.enum(["income", "expense"]),
  color: z.string().default("#14533c"),
  icon: z.string().default("tag"),
});
