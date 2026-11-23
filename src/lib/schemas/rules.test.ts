import { describe, expect, it } from "vitest";
import { createExpenseSchema, createIncomeSchema, patchExpenseSchema, patchIncomeSchema, scheduleSchema } from "./rules";

const accountId = "7d1e5f5a-3c1b-4a7e-9a40-2b1e0c9d8f11";

describe("scheduleSchema (mirrors the engine's Schedule, FLT-INC-02)", () => {
  it("accepts every schedule type", () => {
    for (const s of [
      { kind: "once", date: "2026-11-10" },
      { kind: "daily", start: "2026-11-10" },
      { kind: "weekly", start: "2026-11-10", end: "2027-11-10" },
      { kind: "biweekly", start: "2026-11-10" },
      { kind: "monthly", start: "2026-11-01", day: 31 },
      { kind: "monthly", start: "2026-11-01", day: "last-working-day" },
      { kind: "custom", dates: ["2026-11-10", "2026-12-01"] },
    ]) {
      expect(scheduleSchema.safeParse(s).success, JSON.stringify(s)).toBe(true);
    }
  });

  it("rejects impossible dates, end on or before start, bad days and empty or duplicate custom dates", () => {
    for (const s of [
      { kind: "once", date: "2026-02-30" },
      { kind: "weekly", start: "2026-11-10", end: "2026-11-10" },
      { kind: "weekly", start: "2026-11-10", end: "2026-11-09" },
      { kind: "monthly", start: "2026-11-01", day: 0 },
      { kind: "monthly", start: "2026-11-01", day: 32 },
      { kind: "monthly", start: "2026-11-01", day: 1.5 },
      { kind: "monthly", start: "2026-11-01" },
      { kind: "custom", dates: [] },
      { kind: "custom", dates: ["2026-11-10", "2026-11-10"] },
      { kind: "custom", dates: Array.from({ length: 101 }, (_, i) => `2027-01-${String((i % 28) + 1).padStart(2, "0")}`) },
      { kind: "yearly", start: "2026-11-10" },
    ]) {
      expect(scheduleSchema.safeParse(s).success, JSON.stringify(s)).toBe(false);
    }
  });
});

describe("income and expense inputs (FLT-INC-01, FLT-EXP-01)", () => {
  const income = { name: " Retainer ", accountId, amount: "150,000", schedule: { kind: "monthly", start: "2026-11-01", day: 25 }, certainty: "confirmed" };
  const expense = { name: "Rent", accountId, amount: "200,000", kind: "bill", schedule: { kind: "once", date: "2026-11-19" } };

  it("accept a valid income source and expense, trimming names", () => {
    expect(createIncomeSchema.parse(income)).toMatchObject({ name: "Retainer", certainty: "confirmed" });
    expect(createExpenseSchema.parse({ ...expense, category: " Housing " })).toMatchObject({ kind: "bill", category: "Housing" });
  });

  it("require the fields the PRD lists", () => {
    for (const key of ["name", "accountId", "amount", "schedule", "certainty"] as const) {
      expect(createIncomeSchema.safeParse({ ...income, [key]: undefined }).success, key).toBe(false);
    }
    for (const key of ["name", "accountId", "amount", "schedule", "kind"] as const) {
      expect(createExpenseSchema.safeParse({ ...expense, [key]: undefined }).success, key).toBe(false);
    }
  });

  it("reject unknown certainty and expense kinds", () => {
    expect(createIncomeSchema.safeParse({ ...income, certainty: "likely" }).success).toBe(false);
    expect(createExpenseSchema.safeParse({ ...expense, kind: "luxury" }).success).toBe(false);
  });

  it("every expense kind the PRD names can be created", () => {
    for (const kind of ["bill", "subscription", "debt", "variable", "planned", "one_time"]) {
      expect(createExpenseSchema.safeParse({ ...expense, kind }).success, kind).toBe(true);
    }
  });

  it("patches are partial but never empty, and only expenses can pause", () => {
    expect(patchIncomeSchema.parse({ certainty: "uncertain" })).toEqual({ certainty: "uncertain" });
    expect(patchExpenseSchema.parse({ paused: true })).toEqual({ paused: true });
    expect(patchIncomeSchema.safeParse({}).success).toBe(false);
    expect(patchExpenseSchema.safeParse({}).success).toBe(false);
    expect(patchIncomeSchema.safeParse({ paused: true }).success).toBe(false);
  });
});
