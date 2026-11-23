import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { addDays, calendarDate as d } from "../dates";
import { money } from "../money";
import { forecast, safeToSpend } from "./index";
import type { Certainty, ForecastInput, ForecastMode } from "./types";

// PRD section 10: property tests over random plans.

const TODAY = d("2026-11-05");
const ngn = (minor: number) => money(minor, "NGN");
const amount = fc.integer({ min: 1, max: 5_000_000_00 });
const offset = fc.integer({ min: 0, max: 90 });
const certainty = fc.constantFrom<Certainty>("confirmed", "estimated", "uncertain");
const mode = fc.constantFrom<ForecastMode>("cautious", "expected", "optimistic");
const ACCOUNTS = ["a", "b", "c"];

const plan: fc.Arbitrary<ForecastInput> = fc
  .record({
    balances: fc.tuple(amount, amount, amount),
    included: fc.tuple(fc.boolean(), fc.boolean(), fc.boolean()),
    buffer: fc.integer({ min: 0, max: 1_000_000_00 }),
    incomes: fc.array(fc.record({ amount, at: offset, certainty, account: fc.constantFrom(...ACCOUNTS), monthly: fc.boolean() }), { maxLength: 8 }),
    expenses: fc.array(fc.record({ amount, at: offset, account: fc.constantFrom(...ACCOUNTS), monthly: fc.boolean(), linked: fc.boolean() }), { maxLength: 8 }),
    reservations: fc.array(fc.record({ amount, account: fc.constantFrom(...ACCOUNTS) }), { maxLength: 3 }),
  })
  .map((p): ForecastInput => ({
    today: TODAY,
    baseCurrency: "NGN",
    buffer: ngn(p.buffer),
    rates: [],
    accounts: ACCOUNTS.map((id, i) => ({ id, balance: ngn(p.balances[i]), includeInForecast: p.included[i] })),
    incomes: p.incomes.map((x, i) => ({
      id: `i${i}`, name: `Income ${i}`, accountId: x.account, amount: ngn(x.amount), certainty: x.certainty,
      schedule: x.monthly ? { kind: "monthly", start: addDays(TODAY, x.at), day: 15 } : { kind: "once", date: addDays(TODAY, x.at) },
    })),
    expenses: p.expenses.map((x, i) => ({
      id: `e${i}`, name: `Expense ${i}`, accountId: x.account, amount: ngn(x.amount),
      schedule: x.monthly ? { kind: "monthly", start: addDays(TODAY, x.at), day: 31 } : { kind: "once", date: addDays(TODAY, x.at) },
    })),
    commitments: [{ id: "c", linkedExpenseRuleId: p.expenses.findIndex((x) => x.linked) >= 0 ? `e${p.expenses.findIndex((x) => x.linked)}` : undefined }],
    reservations: p.reservations.map((r) => ({ commitmentId: "c", accountId: r.account, amount: ngn(r.amount) })),
  }));

const firstIncluded = (input: ForecastInput) => input.accounts.find((a) => a.includeInForecast);

describe("forecast properties", () => {
  it("spending X today lowers every P(d) by exactly X", () => {
    fc.assert(
      fc.property(plan, mode, amount, (input, m, x) => {
        const account = firstIncluded(input);
        fc.pre(account !== undefined);
        const spent: ForecastInput = {
          ...input,
          expenses: [...input.expenses, { id: "spend", name: "Spend", accountId: account!.id, amount: ngn(x), schedule: { kind: "once", date: TODAY } }],
        };
        const before = forecast(input, m).days;
        const after = forecast(spent, m).days;
        after.forEach((day, i) => expect(day.balance.amountMinor).toBe(before[i].balance.amountMinor - x));
      }),
    );
  });

  it("reservations never change the total", () => {
    fc.assert(
      fc.property(plan, mode, (input, m) => {
        expect(forecast(input, m).total).toEqual(forecast({ ...input, reservations: [] }, m).total);
      }),
    );
  });

  it("adding confirmed income never lowers Safe-to-Spend", () => {
    fc.assert(
      fc.property(plan, amount, offset, (input, x, at) => {
        const account = firstIncluded(input);
        fc.pre(account !== undefined);
        const more: ForecastInput = {
          ...input,
          incomes: [...input.incomes, { id: "more", name: "More", accountId: account!.id, amount: ngn(x), certainty: "confirmed", schedule: { kind: "once", date: addDays(TODAY, at) } }],
        };
        expect(safeToSpend(more).total.amountMinor).toBeGreaterThanOrEqual(safeToSpend(input).total.amountMinor);
      }),
    );
  });

  it("Safe-to-Spend equals the Cautious lowest point minus the buffer, floored at zero (D1)", () => {
    fc.assert(
      fc.property(plan, (input) => {
        const sts = safeToSpend(input);
        const lowest = Math.min(...forecast(input, "cautious").days.map((day) => day.balance.amountMinor));
        expect(sts.lowest.balance.amountMinor).toBe(lowest);
        expect(sts.total.amountMinor).toBe(Math.max(0, lowest - input.buffer.amountMinor));
        expect(sts.total.amountMinor + (sts.shortfall?.amountMinor ?? 0)).toBe(Math.max(0, lowest - input.buffer.amountMinor) + Math.max(0, input.buffer.amountMinor - lowest));
      }),
    );
  });

  it("more permissive modes never project less", () => {
    fc.assert(
      fc.property(plan, (input) => {
        const [c, e, o] = (["cautious", "expected", "optimistic"] as const).map((m) => forecast(input, m).days);
        c.forEach((day, i) => {
          expect(e[i].balance.amountMinor).toBeGreaterThanOrEqual(day.balance.amountMinor);
          expect(o[i].balance.amountMinor).toBeGreaterThanOrEqual(e[i].balance.amountMinor);
        });
      }),
    );
  });

  it("running balances agree with P(d), and the timeline is in date order", () => {
    fc.assert(
      fc.property(plan, mode, (input, m) => {
        const f = forecast(input, m);
        let running = f.available.amountMinor;
        for (const entry of f.entries) {
          running += entry.effect.amountMinor;
          expect(entry.running.amountMinor).toBe(running);
        }
        f.entries.slice(1).forEach((entry, i) => expect(entry.date >= f.entries[i].date).toBe(true));
        for (const day of f.days) {
          const last = f.entries.filter((e) => e.date <= day.date).at(-1);
          expect(day.balance.amountMinor).toBe(last ? last.running.amountMinor : f.available.amountMinor);
        }
      }),
    );
  });

  it("is deterministic: the same input gives the same forecast", () => {
    fc.assert(fc.property(plan, mode, (input, m) => { expect(forecast(input, m)).toEqual(forecast(structuredClone(input), m)); }));
  });
});
