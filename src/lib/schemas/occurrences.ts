import { z } from "zod";
import { isCalendarDate } from "@float/engine";
import { certainties } from "./rules";

const date = z.string().refine(isCalendarDate, "Enter a real date as YYYY-MM-DD");
const amount = z.string().trim().min(1, "Enter an amount").max(32);

/** What happened to one occurrence (FLT-INC-03, 04, FLT-EXP-02). Which statuses fit is checked against the rule. */
export const markOccurrenceSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("received"), amount: amount.optional(), date: date.optional() }),
  z.object({ status: z.literal("paid"), amount: amount.optional(), date: date.optional() }),
  z.object({ status: z.literal("late"), newDate: date }),
  z.object({ status: z.literal("missed") }),
  z.object({ status: z.literal("skipped") }),
  z
    .object({ status: z.literal("expected"), amount: amount.nullable().optional(), certainty: z.enum(certainties).nullable().optional() })
    .refine((v) => v.amount !== undefined || v.certainty !== undefined, { message: "Nothing to change" }),
]);

export const occurrenceKeySchema = z.object({
  ruleType: z.enum(["income", "expense"]),
  ruleId: z.uuid(),
  date,
});

export type MarkOccurrenceInput = z.infer<typeof markOccurrenceSchema>;
