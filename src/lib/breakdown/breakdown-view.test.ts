import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { snapshotFixture, fixtureIds } from "@/lib/snapshot/fixtures";
import { breakdownView, roundLines } from "./breakdown-view";

const ngn = (major: number) => major * 100;

describe("breakdownView() — FLT-FCT-08 on the worked example", () => {
  const view = breakdownView(snapshotFixture());

  it("walks from total to Safe-to-Spend", () => {
    expect(view.steps).toEqual({
      totalMinor: ngn(500_000),
      reservedMinor: ngn(200_000),
      availableMinor: ngn(300_000),
      itemsMinor: ngn(-83_000),
      lowestMinor: ngn(217_000),
      lowestDate: "2026-11-22",
      bufferMinor: ngn(50_000),
      safeToSpendMinor: ngn(167_000),
    });
  });

  it("lists the counted items up to the lowest day, including rent paid from its reservation", () => {
    expect(view.items.map((i) => [i.date, i.name, i.effectMinor])).toEqual([
      ["2026-11-07", "Electricity", ngn(-20_000)],
      ["2026-11-15", "Subscription", ngn(-8_000)],
      ["2026-11-19", "Rent", 0],
      ["2026-11-20", "Internet", ngn(-25_000)],
      ["2026-11-22", "Loan repayment", ngn(-30_000)],
    ]);
    expect(view.items.find((i) => i.name === "Rent")!.fromReservationMinor).toBe(ngn(200_000));
    expect(view.laterItems).toBe(1);
  });

  it("every figure sums to the headline", () => {
    const s = view.steps;
    expect(s.totalMinor - s.reservedMinor).toBe(s.availableMinor);
    expect(s.availableMinor + view.items.reduce((sum, i) => sum + i.effectMinor, 0)).toBe(s.lowestMinor);
    expect(s.availableMinor + s.itemsMinor).toBe(s.lowestMinor);
    expect(s.lowestMinor - s.bufferMinor).toBe(s.safeToSpendMinor);
  });

  it("lists income left out of Safe-to-Spend with its reason", () => {
    expect(view.excluded).toEqual([{ date: "2026-11-10", name: "Freelance payment", amountMinor: ngn(150_000), reason: "estimated" }]);
  });

  it("names a shortfall instead of a negative Safe-to-Spend", () => {
    const tight = breakdownView(snapshotFixture({ settings: { ...snapshotFixture().settings, bufferMinor: ngn(300_000) } }));
    expect(tight.steps.safeToSpendMinor).toBe(0);
    expect(tight.shortfallMinor).toBe(ngn(83_000));
  });

  it("lists rates with their date and note, and the assumptions", () => {
    const withUsd = breakdownView(
      snapshotFixture({
        accounts: [...snapshotFixture().accounts, { id: fixtureIds.dom, name: "Dom", type: "foreign", currency: "USD", balanceMinor: 100_00, includeInForecast: true }],
        rates: [{ from: "USD", to: "NGN", rate: "1500.50000000", effectiveDate: "2026-10-20", sourceNote: "Bank app" }],
      }),
    );
    expect(withUsd.rates).toEqual([{ from: "USD", to: "NGN", rate: "1500.5", effectiveDate: "2026-10-20", sourceNote: "Bank app", stale: true }]);
    expect(view.assumptions.horizonEnd).toBe("2027-02-03");
    expect(view.assumptions.timezone).toBe("Africa/Lagos");
  });

  it("explains accounts left out for want of a rate and accounts the user left out", () => {
    const v = breakdownView(
      snapshotFixture({
        accounts: [
          ...snapshotFixture().accounts,
          { id: fixtureIds.dom, name: "Dom", type: "foreign", currency: "USD", balanceMinor: 1, includeInForecast: true },
          { id: fixtureIds.savings, name: "Savings", type: "savings", currency: "NGN", balanceMinor: 1, includeInForecast: false },
        ],
      }),
    );
    expect(v.leftOutAccounts).toEqual([
      { name: "Dom", reason: "no-rate", currency: "USD" },
      { name: "Savings", reason: "excluded", currency: "NGN" },
    ]);
  });
});

describe("display figures (whole units) still add up — CLAUDE.md rounding note", () => {
  it("rounds the whole chain from total to Safe-to-Spend so each step reads as a sum", () => {
    // ₦1,000.50 total with kobo everywhere: displayed lines must still add up on screen.
    const v = breakdownView(
      snapshotFixture({
        accounts: [{ ...snapshotFixture().accounts[0], balanceMinor: 50_000_050 }],
        expenses: snapshotFixture().expenses.map((e) => ({ ...e, amountMinor: e.amountMinor + 49 })),
      }),
    );
    const d = v.display;
    for (const x of [d.totalMinor, d.reservedMinor, d.availableMinor, d.lowestMinor, d.bufferMinor, d.safeToSpendMinor, ...d.itemsMinor]) expect(Math.abs(x) % 100).toBe(0);
    expect(d.totalMinor - d.reservedMinor).toBe(d.availableMinor);
    expect(d.availableMinor + d.itemsMinor.reduce((a, b) => a + b, 0)).toBe(d.lowestMinor);
    expect(d.lowestMinor - d.bufferMinor).toBe(d.safeToSpendMinor);
  });
});

describe("roundLines(): displayed lines always add up to the displayed total", () => {
  it("rounds running balances, not lines", () => {
    // ₦0.50 + ₦0.50 + ₦0.50 from ₦0: naive half-even rounding shows 0 + 0 + 0 against a total of ₦2.
    const { lines, start, end } = roundLines(0, [50, 50, 50], 2);
    expect(start).toBe(0);
    expect(end).toBe(200);
    expect(lines.reduce((a, b) => a + b, 0)).toBe(end - start);
    expect(lines.every((l) => l % 100 === 0)).toBe(true);
  });

  it("holds for any amounts in kobo, each line within one unit of the truth", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e10, max: 1e10 }), fc.array(fc.integer({ min: -1e9, max: 1e9 }), { maxLength: 30 }), (start, effects) => {
        const r = roundLines(start, effects, 2);
        expect(r.start + r.lines.reduce((a, b) => a + b, 0)).toBe(r.end);
        effects.forEach((e, i) => expect(Math.abs(r.lines[i] - e)).toBeLessThanOrEqual(100));
        expect(Math.abs(r.end - (start + effects.reduce((a, b) => a + b, 0)))).toBeLessThanOrEqual(50);
      }),
    );
  });
});
