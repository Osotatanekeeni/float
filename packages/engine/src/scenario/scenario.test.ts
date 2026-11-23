import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { addDays, calendarDate as d } from "../dates";
import { money } from "../money";
import { forecast, safeToSpend, workedExample, type ForecastInput } from "../forecast";
import { applyScenario, compareScenario, type ScenarioChange } from "./index";

const ngn = (major: number) => money(major * 100, "NGN");
const real = workedExample;
const today = d("2026-11-05");

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const compare = (...changes: ScenarioChange[]) => compareScenario(real(), changes, "cautious");

describe("verdict — FLT-SIM-03 (PRD fixtures on the worked example)", () => {
  it("a ₦120,000 phone today is affordable, lowest point ₦97,000", () => {
    const result = compare({ type: "add-expense", name: "Phone", accountId: "current", amount: ngn(120_000), date: today });
    expect(result.verdict).toEqual({ kind: "affordable", lowest: { date: "2026-11-22", balance: ngn(97_000) } });
  });

  it("a ₦200,000 laptop today is not affordable, first below the buffer on Nov 20", () => {
    const result = compare({ type: "add-expense", name: "Laptop", accountId: "current", amount: ngn(200_000), date: today });
    expect(result.verdict).toEqual({ kind: "not-affordable", lowest: { date: "2026-11-22", balance: ngn(17_000) }, firstBelowBuffer: "2026-11-20" });
  });

  it("affordable but within 20% of the buffer is 'close'", () => {
    // Lowest ₦217,000 - ₦160,000 = ₦57,000: above the ₦50,000 buffer, below ₦60,000.
    expect(compare({ type: "add-expense", name: "TV", accountId: "current", amount: ngn(160_000), date: today }).verdict.kind).toBe("close-to-buffer");
    // Exactly 20% above (₦60,000) is no longer close.
    expect(compare({ type: "add-expense", name: "TV", accountId: "current", amount: ngn(157_000), date: today }).verdict.kind).toBe("affordable");
    // Landing exactly on the buffer is still affordable, just close.
    expect(compare({ type: "add-expense", name: "TV", accountId: "current", amount: ngn(167_000), date: today }).verdict.kind).toBe("close-to-buffer");
  });
});

describe("each change type against the real forecast — FLT-SIM-01", () => {
  it("one-off expense lowers every day from its date", () => {
    const r = compare({ type: "add-expense", name: "Phone", accountId: "current", amount: ngn(120_000), date: d("2026-11-12") });
    r.scenario.forecast.days.forEach((day, i) => {
      const expected = day.date >= "2026-11-12" ? 120_000_00 : 0;
      expect(r.real.forecast.days[i].balance.amountMinor - day.balance.amountMinor).toBe(expected);
    });
    expect(r.deltas.safeToSpend).toEqual(ngn(-120_000));
  });

  it("extra recurring confirmed income raises the later milestones and leaves earlier ones", () => {
    const r = compare({ type: "add-income", name: "Side gig", accountId: "current", amount: ngn(30_000), schedule: { kind: "monthly", start: today, day: 28 }, certainty: "confirmed" });
    expect(r.deltas.milestones).toEqual({ 7: ngn(0), 14: ngn(0), 30: ngn(30_000), 60: ngn(60_000), 90: ngn(90_000) });
    expect(r.deltas.safeToSpend).toEqual(ngn(0)); // the lowest point (Nov 22) comes before the first payment
  });

  it("extra estimated income changes nothing in Cautious but shows in Expected", () => {
    const change: ScenarioChange = { type: "add-income", name: "Maybe", accountId: "current", amount: ngn(10_000), schedule: { kind: "once", date: d("2026-11-06") }, certainty: "estimated" };
    expect(compare(change).deltas.safeToSpend).toEqual(ngn(0));
    expect(compareScenario(real(), [change], "expected").deltas.milestones[7]).toEqual(ngn(10_000));
  });

  it("delay income: the client pays two weeks late", () => {
    const r = compare({ type: "delay-income", incomeId: "salary", scheduledDate: d("2026-11-25"), newDate: d("2026-12-09") });
    expect(r.scenario.forecast.entries.find((e) => e.ruleId === "salary")).toMatchObject({ date: "2026-12-09", status: "late" });
    expect(r.deltas.milestones[14]).toEqual(ngn(0));
    expect(r.deltas.milestones[30]).toEqual(ngn(-400_000));
    expect(r.scenario.safeToSpend.perDay).toMatchObject({ days: 34, until: "2026-12-09" });
  });

  it("remove income: a whole source, or one occurrence", () => {
    const whole = compare({ type: "remove-income", incomeId: "salary" });
    expect(whole.scenario.forecast.entries.some((e) => e.ruleId === "salary")).toBe(false);
    expect(whole.deltas.milestones[90]).toEqual(ngn(-400_000));
    const one = compare({ type: "remove-income", incomeId: "salary", scheduledDate: d("2026-11-25") });
    expect(one.deltas.milestones[90]).toEqual(ngn(-400_000));
    expect(one.scenario.safeToSpend.perDay).toBeUndefined();
  });

  it("skip one expense occurrence, or remove the expense", () => {
    expect(compare({ type: "skip-expense", expenseId: "loan", scheduledDate: d("2026-11-22") }).deltas.lowest).toEqual(ngn(30_000));
    expect(compare({ type: "remove-expense", expenseId: "internet" }).deltas.safeToSpend).toEqual(ngn(25_000));
  });

  it("change a recurring amount", () => {
    const input: ForecastInput = { ...real(), expenses: [...real().expenses, { id: "netflix", name: "Streaming", accountId: "current", amount: ngn(5_000), schedule: { kind: "monthly", start: today, day: 10 } }] };
    const r = compareScenario(input, [{ type: "change-amount", ruleType: "expense", ruleId: "netflix", amount: ngn(7_000) }], "cautious");
    expect(r.deltas.milestones).toEqual({ 7: ngn(-2_000), 14: ngn(-2_000), 30: ngn(-2_000), 60: ngn(-4_000), 90: ngn(-6_000) });
  });

  it("change an income amount, keeping a real record's overrides when delaying", () => {
    expect(compare({ type: "change-amount", ruleType: "income", ruleId: "salary", amount: ngn(300_000) }).deltas.milestones[90]).toEqual(ngn(-100_000));
    const input: ForecastInput = { ...real(), occurrences: [{ ruleType: "income", ruleId: "salary", scheduledDate: d("2026-11-25"), status: "expected", overrideAmount: ngn(380_000) }] };
    const r = compareScenario(input, [{ type: "delay-income", incomeId: "salary", scheduledDate: d("2026-11-25"), newDate: d("2026-12-01") }], "cautious");
    expect(r.scenario.forecast.entries.find((e) => e.ruleId === "salary")).toMatchObject({ date: "2026-12-01", amount: ngn(380_000) });
    const missed = applyScenario({ ...input, occurrences: [{ ...input.occurrences![0], status: "late", rescheduledTo: d("2026-12-01") }] }, [{ type: "remove-income", incomeId: "salary", scheduledDate: d("2026-11-25") }]);
    expect(missed.input.occurrences).toEqual([{ ruleType: "income", ruleId: "salary", scheduledDate: "2026-11-25", status: "missed", overrideAmount: ngn(380_000), rescheduledTo: undefined }]);
    expect(() => forecast(missed.input, "cautious")).not.toThrow();
  });

  it("change a reservation: releasing the rent reserve shows the rent as a normal bill", () => {
    const r = compare({ type: "change-reservation", commitmentId: "rent", accountId: "current", amount: ngn(0) });
    expect(r.scenario.forecast.available).toEqual(ngn(500_000));
    expect(r.scenario.forecast.entries.find((e) => e.ruleId === "rent")!.effect).toEqual(ngn(-200_000));
    expect(r.deltas.safeToSpend).toEqual(ngn(0));
    const more = compare({ type: "change-reservation", commitmentId: "rent", accountId: "current", amount: ngn(250_000) });
    expect(more.deltas.safeToSpend).toEqual(ngn(-50_000));
  });

  it("change the buffer", () => {
    const r = compare({ type: "change-buffer", amount: ngn(100_000) });
    expect(r.deltas.safeToSpend).toEqual(ngn(-50_000));
    expect(r.deltas.lowest).toEqual(ngn(0));
  });

  it("change the mode moves the chart, never Safe-to-Spend (D1)", () => {
    const r = compare({ type: "change-mode", mode: "expected" });
    expect(r.scenario.forecast.mode).toBe("expected");
    expect(r.deltas.milestones[7]).toEqual(ngn(150_000));
    expect(r.deltas.safeToSpend).toEqual(ngn(0));
  });

  it("later changes win when two touch the same thing", () => {
    const r = compare({ type: "change-buffer", amount: ngn(100_000) }, { type: "change-buffer", amount: ngn(0) });
    expect(r.scenario.safeToSpend.total).toEqual(ngn(217_000));
  });
});

describe("stale references — FLT-SIM-05", () => {
  it("changes that point at deleted items are flagged and left out", () => {
    const changes: ScenarioChange[] = [
      { type: "remove-income", incomeId: "gone" },
      { type: "delay-income", incomeId: "salary", scheduledDate: d("2026-11-24"), newDate: d("2026-12-01") },
      { type: "skip-expense", expenseId: "gone", scheduledDate: today },
      { type: "remove-expense", expenseId: "gone" },
      { type: "change-amount", ruleType: "income", ruleId: "gone", amount: ngn(1) },
      { type: "change-amount", ruleType: "expense", ruleId: "gone", amount: ngn(1) },
      { type: "change-reservation", commitmentId: "gone", accountId: "current", amount: ngn(1) },
      { type: "change-reservation", commitmentId: "rent", accountId: "gone", amount: ngn(1) },
      { type: "add-expense", name: "x", accountId: "gone", amount: ngn(1), date: today },
      { type: "add-income", name: "x", accountId: "gone", amount: ngn(1), schedule: { kind: "once", date: today }, certainty: "confirmed" },
      { type: "remove-income", incomeId: "salary" },
    ];
    const applied = applyScenario(real(), changes);
    expect(applied.stale.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(forecast(applied.input, "cautious")).toEqual(forecast(applyScenario(real(), [changes[10]]).input, "cautious"));
  });
});

describe("scenario properties", () => {
  const anyChange: fc.Arbitrary<ScenarioChange> = fc.oneof(
    fc.record({ amount: fc.integer({ min: 1, max: 1_000_000 }), at: fc.integer({ min: 0, max: 90 }) }).map(
      ({ amount, at }): ScenarioChange => ({ type: "add-expense", name: "Spend", accountId: "current", amount: ngn(amount), date: addDays(today, at) }),
    ),
    fc.constantFrom<ScenarioChange>(
      { type: "remove-income", incomeId: "salary" },
      { type: "remove-expense", expenseId: "rent" },
      { type: "skip-expense", expenseId: "loan", scheduledDate: d("2026-11-22") },
      { type: "delay-income", incomeId: "salary", scheduledDate: d("2026-11-25"), newDate: d("2026-12-25") },
      { type: "change-reservation", commitmentId: "rent", accountId: "current", amount: ngn(50_000) },
      { type: "change-buffer", amount: ngn(10_000) },
      { type: "change-mode", mode: "optimistic" },
      { type: "change-amount", ruleType: "expense", ruleId: "electricity", amount: ngn(1) },
    ),
  );

  it("an empty scenario equals the real forecast", () => {
    const r = compare();
    expect(r.scenario).toEqual(r.real);
    expect(r.deltas).toEqual({ safeToSpend: ngn(0), lowest: ngn(0), milestones: { 7: ngn(0), 14: ngn(0), 30: ngn(0), 60: ngn(0), 90: ngn(0) } });
  });

  it("never changes the real data (invariant 5) and deltas equal scenario minus real (FLT-SIM-02)", () => {
    fc.assert(
      fc.property(fc.array(anyChange, { maxLength: 6 }), (changes) => {
        const input = deepFreeze(real());
        const r = compareScenario(input, changes, "cautious");
        expect(input).toEqual(real());
        expect(r.real.safeToSpend).toEqual(safeToSpend(real()));
        expect(r.deltas.safeToSpend.amountMinor).toBe(r.scenario.safeToSpend.total.amountMinor - r.real.safeToSpend.total.amountMinor);
        expect(r.deltas.lowest.amountMinor).toBe(r.scenario.forecast.lowest.balance.amountMinor - r.real.forecast.lowest.balance.amountMinor);
        for (const n of [7, 14, 30, 60, 90] as const) {
          expect(r.deltas.milestones[n].amountMinor).toBe(r.scenario.forecast.milestones[n].amountMinor - r.real.forecast.milestones[n].amountMinor);
        }
      }),
    );
  });

  it("the verdict agrees with the scenario's Cautious lowest point and buffer", () => {
    fc.assert(
      fc.property(fc.array(anyChange, { maxLength: 6 }), (changes) => {
        const r = compareScenario(real(), changes, "cautious");
        const applied = applyScenario(real(), changes);
        const lowest = r.scenario.safeToSpend.lowest.balance.amountMinor;
        const buffer = applied.input.buffer.amountMinor;
        expect(r.verdict.kind === "not-affordable").toBe(lowest < buffer);
        if (r.verdict.kind === "not-affordable") {
          const first = forecast(applied.input, "cautious").days.find((day) => day.balance.amountMinor < buffer)!;
          expect(r.verdict.firstBelowBuffer).toBe(first.date);
        }
      }),
    );
  });
});
