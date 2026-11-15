import { z } from "zod";
import { isCalendarDate, isCurrencyCode } from "@float/engine";

// One schema per input, shared by the forms and the route handlers. Amounts travel as major-unit
// strings ("412,300.50") and are turned into integer minor units on the server.
const amount = z.string().trim().min(1).max(32);
const date = z.string().refine(isCalendarDate, "Enter a real date as YYYY-MM-DD");

export const accountTypes = ["bank", "savings", "cash", "foreign", "other"] as const;

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Use 60 characters or fewer"),
  type: z.enum(accountTypes),
  currency: z.string().refine(isCurrencyCode, "Use a supported ISO 4217 code such as NGN"),
  openingBalance: z.string().trim().max(32).transform((value) => value || "0").default("0"),
  date: date.optional(),
});

export const correctionSchema = z.object({ balance: amount, date: date.optional() });

export const patchAccountSchema = z.object({ includeInForecast: z.boolean() });

export const transferSchema = z
  .object({
    fromAccountId: z.uuid("Choose an account"),
    toAccountId: z.uuid("Choose an account"),
    amount: z.string().trim().min(1, "Enter an amount").max(32),
    date: date.optional(),
    rate: z.object({ value: amount, effectiveDate: date }).optional(),
  })
  .refine((t) => t.fromAccountId !== t.toAccountId, { path: ["toAccountId"], message: "Choose two different accounts" });

export const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
