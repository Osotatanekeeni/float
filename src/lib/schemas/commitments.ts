import { z } from "zod";
import { isCalendarDate } from "@float/engine";

// Commitments and reservations (FLT-COM-01, 02, 03). The target is in the base currency; each
// reservation is in the currency of the account it is held in.
const amount = z.string().trim().min(1, "Enter an amount").max(32);
const date = z.string().refine(isCalendarDate, "Enter a real date as YYYY-MM-DD");

export const createCommitmentSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Use 60 characters or fewer"),
  target: amount,
  targetDate: date.optional(),
  linkedExpenseRuleId: z.uuid().optional(),
  reserve: z
    .array(z.object({ accountId: z.uuid("Choose an account"), amount }))
    .max(20)
    .refine((list) => new Set(list.map((r) => r.accountId)).size === list.length, "Reserve from each account once")
    .optional(),
});

export const changeReservationSchema = z.object({
  accountId: z.uuid("Choose an account"),
  amount,
  direction: z.enum(["top-up", "reduce"]),
});

export type CreateCommitmentInput = z.infer<typeof createCommitmentSchema>;
