import { z } from "zod";
import { compareDates, isCalendarDate, type CalendarDate, type Schedule } from "@float/engine";

// Income sources and expense rules (FLT-INC-01, FLT-EXP-01): one schema per input, shared by the
// forms and the route handlers. Amounts travel as major-unit strings, parsed in the account's currency.

const date = z
  .string()
  .refine(isCalendarDate, "Enter a real date as YYYY-MM-DD")
  .transform((value) => value as CalendarDate);
const amount = z.string().trim().min(1, "Enter an amount").max(32);
const name = z.string().trim().min(1, "Enter a name").max(60, "Use 60 characters or fewer");
const endAfterStart = (s: { start: CalendarDate; end?: CalendarDate }) => s.end === undefined || compareDates(s.end, s.start) > 0;
const endMessage = { path: ["end"], message: "End date must be after the start date" };

export const scheduleSchema: z.ZodType<Schedule> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("once"), date }),
  z.object({ kind: z.enum(["daily", "weekly", "biweekly"]), start: date, end: date.optional() }).refine(endAfterStart, endMessage),
  z
    .object({
      kind: z.literal("monthly"),
      start: date,
      end: date.optional(),
      day: z.union([z.int().min(1, "Choose a day from 1 to 31").max(31, "Choose a day from 1 to 31"), z.literal("last-working-day")]),
    })
    .refine(endAfterStart, endMessage),
  z.object({
    kind: z.literal("custom"),
    dates: z
      .array(date)
      .min(1, "Add at least one date")
      .max(100, "Use 100 dates or fewer")
      .refine((dates) => new Set(dates).size === dates.length, "Each date can appear once"),
  }),
]);

export const certainties = ["confirmed", "estimated", "uncertain"] as const;
export const expenseKinds = ["bill", "subscription", "debt", "variable", "planned", "one_time"] as const;

export const createIncomeSchema = z.object({
  name,
  accountId: z.uuid("Choose an account"),
  amount,
  schedule: scheduleSchema,
  certainty: z.enum(certainties),
});

export const createExpenseSchema = z.object({
  name,
  accountId: z.uuid("Choose an account"),
  amount,
  kind: z.enum(expenseKinds),
  category: z.string().trim().min(1).max(40, "Use 40 characters or fewer").optional(),
  schedule: scheduleSchema,
});

const notEmpty = (value: object) => Object.keys(value).length > 0;
const nothingToChange = { message: "Nothing to change" };

export const patchIncomeSchema = createIncomeSchema.partial().strict().refine(notEmpty, nothingToChange);
export const patchExpenseSchema = createExpenseSchema
  .extend({ paused: z.boolean() })
  .partial()
  .strict()
  .refine(notEmpty, nothingToChange);

export type CreateIncomeInput = z.infer<typeof createIncomeSchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type PatchIncomeInput = z.infer<typeof patchIncomeSchema>;
export type PatchExpenseInput = z.infer<typeof patchExpenseSchema>;
