import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { calendarDate as d } from "../dates";
import { money } from "../money";
import { workedExample } from "./fixtures";
import { forecast, safeToSpend } from "./index";
import type { ForecastInput, OccurrenceRecord } from "./types";

const ngn = (major: number) => money(major * 100, "NGN");
const usd = (major: number) => money(major * 100, "USD");
const base = workedExample;

function withRecords(...occurrences: OccurrenceRecord[]): ForecastInput {
  return { ...base(), occurrences };
}

const salary = (status: OccurrenceRecord["status"], extra: Partial<OccurrenceRecord> = {}): OccurrenceRecord => ({
  ruleType: "income", ruleId: "salary", scheduledDate: d("2026-11-25"), status, ...extra,
});

describe("income occurrence status — FLT-INC-04", () => {
  it("late income (named scenario): the salary moves to its new date and the per-day figure stretches", () => {
    const input = withRecords(salary("late", { rescheduledTo: d("2026-12-02") }));
    const entry = forecast(input, "cautious").entries.find((e) => e.ruleId === "salary")!;
    expect(entry).toMatchObject({ date: "2026-12-02", scheduledDate: "2026-11-25", status: "late", effect: ngn(400_000) });
    const sts = safeToSpend(input);
    expect(sts.total).toEqual(ngn(167_000));
    expect(sts.perDay).toEqual({ amount: money(Math.floor(167_000_00 / 27), "NGN"), days: 27, until: "2026-12-02" });
  });

  it("missed income (named scenario): removed from every forecast, so no per-day figure", () => {
    const input = withRecords(salary("missed"));
    for (const mode of ["cautious", "expected", "optimistic"] as const) {
      expect(forecast(input, mode).entries.some((e) => e.ruleId === "salary")).toBe(false);
    }
    expect(safeToSpend(input).perDay).toBeUndefined();
    expect(forecast(input, "cautious").days[90].balance).toEqual(ngn(217_000));
  });

  it("received income leaves the forecast: its transaction is already in the balance", () => {
    expect(forecast(withRecords(salary("received")), "cautious").entries.some((e) => e.ruleId === "salary")).toBe(false);
  });

  it("late to a date past the horizon drops off the timeline", () => {
    expect(forecast(withRecords(salary("late", { rescheduledTo: d("2027-03-01") })), "optimistic").entries.some((e) => e.ruleId === "salary")).toBe(false);
  });

  it("late from a date before the window still lands on its new date", () => {
    const input: ForecastInput = {
      ...base(),
      incomes: [{ id: "old", name: "Old invoice", accountId: "current", amount: ngn(10_000), schedule: { kind: "once", date: d("2026-09-01") }, certainty: "confirmed" }],
      occurrences: [{ ruleType: "income", ruleId: "old", scheduledDate: d("2026-09-01"), status: "late", rescheduledTo: d("2026-11-08") }],
    };
    expect(forecast(input, "cautious").entries.map((e) => [e.ruleId, e.date])).toContainEqual(["old", "2026-11-08"]);
  });

  it("records for dates the schedule doesn't produce, or rules that no longer exist, are ignored", () => {
    const input = withRecords(
      { ruleType: "income", ruleId: "salary", scheduledDate: d("2026-11-24"), status: "missed" },
      { ruleType: "income", ruleId: "salary", scheduledDate: d("2026-11-20"), status: "late", rescheduledTo: d("2026-11-21") },
      { ruleType: "income", ruleId: "deleted", scheduledDate: d("2026-11-25"), status: "missed" },
    );
    expect(forecast(input, "cautious")).toEqual(forecast(base(), "cautious"));
  });
});

describe("per-occurrence certainty and amount — FLT-INC-03", () => {
  it("changing one occurrence's certainty leaves the source and its other occurrences alone", () => {
    const input: ForecastInput = {
      ...base(),
      incomes: [{ id: "retainer", name: "Retainer", accountId: "current", amount: ngn(100_000), schedule: { kind: "monthly", start: d("2026-11-01"), day: 15 }, certainty: "estimated" }],
      occurrences: [{ ruleType: "income", ruleId: "retainer", scheduledDate: d("2026-12-15"), status: "expected", overrideCertainty: "confirmed" }],
    };
    const before = structuredClone(input.incomes);
    const rows = forecast(input, "cautious").entries.filter((e) => e.ruleId === "retainer").map((e) => [e.date, e.certainty, e.excluded]);
    expect(rows).toEqual([
      ["2026-11-15", "estimated", "mode"],
      ["2026-12-15", "confirmed", undefined],
      ["2027-01-15", "estimated", "mode"],
    ]);
    expect(input.incomes).toEqual(before);
  });

  it("an amount override replaces the estimate for that occurrence only", () => {
    const input = withRecords({ ruleType: "expense", ruleId: "electricity", scheduledDate: d("2026-11-07"), status: "expected", overrideAmount: ngn(23_000) });
    expect(forecast(input, "cautious").entries.find((e) => e.ruleId === "electricity")!.effect).toEqual(ngn(-23_000));
  });

  it("an empty 'expected' record changes nothing", () => {
    fc.assert(
      fc.property(fc.constantFrom(...base().expenses.map((e) => e.id)), (id) => {
        const rule = base().expenses.find((e) => e.id === id)!;
        const date = rule.schedule.kind === "once" ? rule.schedule.date : d("2026-11-05");
        const input = withRecords({ ruleType: "expense", ruleId: id, scheduledDate: date, status: "expected" });
        expect(forecast(input, "expected")).toEqual(forecast(base(), "expected"));
      }),
    );
  });
});

describe("expense occurrence status — FLT-EXP-02", () => {
  const generator: ForecastInput = {
    ...base(),
    expenses: [
      ...base().expenses,
      { id: "fuel", name: "Generator fuel", accountId: "current", amount: ngn(15_000), schedule: { kind: "monthly", start: d("2026-01-01"), day: 1 }, trackedFrom: d("2026-10-01") },
    ],
  };

  it("an unpaid expense past its date stays in the forecast on today's date, in every mode", () => {
    for (const mode of ["cautious", "expected", "optimistic"] as const) {
      const entry = forecast(generator, mode).entries.find((e) => e.ruleId === "fuel")!;
      expect(entry).toMatchObject({ date: "2026-11-05", scheduledDate: "2026-11-01", status: "overdue", effect: ngn(-15_000) });
    }
    expect(forecast(generator, "cautious").days[0].balance).toEqual(ngn(285_000));
  });

  it("paid or skipped occurrences leave the forecast", () => {
    for (const status of ["paid", "skipped"] as const) {
      const input = { ...generator, occurrences: [{ ruleType: "expense" as const, ruleId: "fuel", scheduledDate: d("2026-11-01"), status }] };
      expect(forecast(input, "cautious").entries.filter((e) => e.ruleId === "fuel").map((e) => e.scheduledDate)).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
    }
  });

  it("looks back at most 30 days, and never before the rule was tracked", () => {
    const daily = (trackedFrom?: string): ForecastInput => ({
      ...base(),
      expenses: [{ id: "bus", name: "Bus fare", accountId: "current", amount: ngn(1_000), schedule: { kind: "daily", start: d("2020-01-01") }, ...(trackedFrom && { trackedFrom: d(trackedFrom) }) }],
    });
    const overdue = (input: ForecastInput) => forecast(input, "cautious").entries.filter((e) => e.status === "overdue").map((e) => e.scheduledDate);
    expect(overdue(daily("2020-01-01"))).toHaveLength(30);
    expect(overdue(daily("2020-01-01"))[0]).toBe("2026-10-06");
    expect(overdue(daily("2026-11-03"))).toEqual(["2026-11-03", "2026-11-04"]);
    expect(overdue(daily("2026-11-20"))).toEqual([]);
    expect(overdue(daily())).toEqual([]);
  });
});

describe("overdue income is downgraded — FLT-INC-06", () => {
  const invoice = (date: string): ForecastInput => ({
    ...base(),
    incomes: [...base().incomes, { id: "invoice", name: "Invoice", accountId: "current", amount: ngn(50_000), schedule: { kind: "once", date: d(date) }, certainty: "confirmed", trackedFrom: d("2026-10-01") }],
  });

  it("one day after its date, unmarked income is uncertain, flagged, and only Optimistic counts it", () => {
    const entry = (mode: "cautious" | "expected" | "optimistic") => forecast(invoice("2026-11-04"), mode).entries.find((e) => e.ruleId === "invoice")!;
    expect(entry("cautious")).toMatchObject({ date: "2026-11-05", status: "overdue", certainty: "uncertain", excluded: "mode" });
    expect(entry("expected")).toMatchObject({ excluded: "mode" });
    expect(entry("optimistic")).toMatchObject({ effect: ngn(50_000), excluded: undefined });
    expect(safeToSpend(invoice("2026-11-04")).total).toEqual(ngn(167_000));
  });

  it("income due today is not overdue yet", () => {
    expect(forecast(invoice("2026-11-05"), "cautious").entries.find((e) => e.ruleId === "invoice")).toMatchObject({ status: undefined, certainty: "confirmed", effect: ngn(50_000) });
  });

  it("income rescheduled to a date that has also passed is overdue again", () => {
    const input: ForecastInput = { ...invoice("2026-10-20"), occurrences: [{ ruleType: "income", ruleId: "invoice", scheduledDate: d("2026-10-20"), status: "late", rescheduledTo: d("2026-11-01") }] };
    expect(forecast(input, "cautious").entries.find((e) => e.ruleId === "invoice")).toMatchObject({ date: "2026-11-05", status: "overdue", certainty: "uncertain" });
  });
});

describe("occurrence record validation", () => {
  it("rejects statuses that don't fit the rule type, late without a date, and mismatched overrides", () => {
    const bad: OccurrenceRecord[] = [
      salary("paid"),
      { ruleType: "expense", ruleId: "rent", scheduledDate: d("2026-11-19"), status: "received" },
      salary("late"),
      salary("expected", { overrideAmount: usd(1) }),
      { ruleType: "expense", ruleId: "rent", scheduledDate: d("2026-11-19"), status: "expected", overrideCertainty: "confirmed" },
      salary("expected", { rescheduledTo: d("2026-12-01") }),
    ];
    for (const record of bad) expect(() => forecast(withRecords(record), "cautious")).toThrow(/occurrence/i);
  });

  it("rejects two records for the same occurrence", () => {
    expect(() => forecast(withRecords(salary("missed"), salary("received")), "cautious")).toThrow(/occurrence/i);
  });
});
