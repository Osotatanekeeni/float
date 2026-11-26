import { z } from "zod";
import { isCalendarDate, isCurrencyCode, type ScenarioChange } from "@float/engine";
import { certainties, scheduleSchema } from "./rules";

// One schema for a scenario's changes (SIM-01), shared by the builder and the API, stored as JSONB.
const date = z.string().refine(isCalendarDate, "Enter a real date");
const money = z.object({
  amountMinor: z.int().min(0).max(10_000_000_000_000),
  currency: z.string().refine(isCurrencyCode, "Unknown currency"),
});
const id = z.string().min(1).max(64);

export const scenarioChangeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add-expense"), name: z.string().trim().min(1).max(60), accountId: id, amount: money, date }),
  z.object({ type: z.literal("add-income"), name: z.string().trim().min(1).max(60), accountId: id, amount: money, schedule: scheduleSchema, certainty: z.enum(certainties) }),
  z.object({ type: z.literal("delay-income"), incomeId: id, scheduledDate: date, newDate: date }),
  z.object({ type: z.literal("remove-income"), incomeId: id, scheduledDate: date.optional() }),
  z.object({ type: z.literal("skip-expense"), expenseId: id, scheduledDate: date }),
  z.object({ type: z.literal("remove-expense"), expenseId: id }),
  z.object({ type: z.literal("change-amount"), ruleType: z.enum(["income", "expense"]), ruleId: id, amount: money }),
  z.object({ type: z.literal("change-reservation"), commitmentId: id, accountId: id, amount: money }),
  z.object({ type: z.literal("change-buffer"), amount: money }),
  z.object({ type: z.literal("change-mode"), mode: z.enum(["cautious", "expected", "optimistic"]) }),
]) as unknown as z.ZodType<ScenarioChange>;

export const saveScenarioSchema = z.object({
  name: z.string().trim().min(1, "Give the scenario a name").max(60, "Use 60 characters or fewer"),
  changes: z.array(scenarioChangeSchema).max(50, "Use 50 changes or fewer"),
});
