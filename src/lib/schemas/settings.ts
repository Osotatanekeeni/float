import { z } from "zod";
import { isCalendarDate, isCurrencyCode, isValidTimeZone } from "@float/engine";

// Settings and exchange rates (FLT-FCT-06 buffer, D5 user-entered rates with a date).
export const settingsSchema = z
  .object({
    buffer: z.string().trim().min(1, "Enter a buffer, or 0").max(32),
    defaultMode: z.enum(["cautious", "expected", "optimistic"]),
    timezone: z.string().refine(isValidTimeZone, "Choose a real time zone"),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

export const fxRateSchema = z.object({
  from: z.string().refine(isCurrencyCode, "Choose a currency"),
  rate: z.string().trim().regex(/^\d{1,10}(\.\d{1,8})?$/, "Enter the rate as a number, like 1520 or 1520.50"),
  effectiveDate: z.string().refine(isCalendarDate, "Enter a real date"),
  sourceNote: z.string().trim().max(80, "Use 80 characters or fewer").optional(),
});

export type SettingsInput = z.infer<typeof settingsSchema>;
export type FxRateInput = z.infer<typeof fxRateSchema>;
