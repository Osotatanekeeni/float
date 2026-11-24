import { describe, expect, it } from "vitest";
import { markOccurrenceSchema, occurrenceKeySchema } from "./occurrences";

describe("markOccurrenceSchema (FLT-INC-04, FLT-EXP-02)", () => {
  it("accepts each status with its own fields", () => {
    expect(markOccurrenceSchema.parse({ status: "received" })).toEqual({ status: "received" });
    expect(markOccurrenceSchema.parse({ status: "received", amount: "380,000", date: "2026-11-26" })).toMatchObject({ amount: "380,000", date: "2026-11-26" });
    expect(markOccurrenceSchema.parse({ status: "paid" })).toEqual({ status: "paid" });
    expect(markOccurrenceSchema.parse({ status: "late", newDate: "2026-12-02" })).toEqual({ status: "late", newDate: "2026-12-02" });
    expect(markOccurrenceSchema.parse({ status: "missed" })).toEqual({ status: "missed" });
    expect(markOccurrenceSchema.parse({ status: "skipped" })).toEqual({ status: "skipped" });
    expect(markOccurrenceSchema.parse({ status: "expected", certainty: "uncertain" })).toEqual({ status: "expected", certainty: "uncertain" });
  });

  it("rejects late without a new date, unknown statuses and bad dates", () => {
    for (const body of [{ status: "late" }, { status: "overdue" }, { status: "paid", date: "2026-02-30" }, {}, { status: "expected" }]) {
      expect(markOccurrenceSchema.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("occurrenceKeySchema (the route segments)", () => {
  it("accepts a rule type, a uuid and a real date", () => {
    expect(occurrenceKeySchema.safeParse({ ruleType: "income", ruleId: "7d1e5f5a-3c1b-4a7e-9a40-2b1e0c9d8f11", date: "2026-11-25" }).success).toBe(true);
    expect(occurrenceKeySchema.safeParse({ ruleType: "bonus", ruleId: "7d1e5f5a-3c1b-4a7e-9a40-2b1e0c9d8f11", date: "2026-11-25" }).success).toBe(false);
    expect(occurrenceKeySchema.safeParse({ ruleType: "income", ruleId: "x", date: "2026-11-25" }).success).toBe(false);
  });
});
