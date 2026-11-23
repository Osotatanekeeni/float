import { describe, expect, it } from "vitest";
import { calendarDate as d } from "../dates";
import { fxRate, money } from "../money";
import { workedExample } from "./fixtures";
import { forecast, safeToSpend } from "./index";
import type { ForecastInput } from "./types";

const ngn = (major: number) => money(major * 100, "NGN");
const usd = (major: number) => money(major * 100, "USD");

function rowsOf(input: ForecastInput, mode: Parameters<typeof forecast>[1] = "cautious") {
  return forecast(input, mode).entries.map((e) => [e.date, e.name, e.effect.amountMinor / 100, e.running.amountMinor / 100]);
}

describe("worked example (PRD 2.5) — FLT-FCT-07", () => {
  it("Safe-to-Spend is ₦167,000 from the lowest point ₦217,000 on Nov 22, ₦8,350 a day for 20 days", () => {
    const sts = safeToSpend(workedExample());
    expect(sts.total).toEqual(ngn(167_000));
    expect(sts.lowest).toEqual({ date: "2026-11-22", balance: ngn(217_000) });
    expect(sts.buffer).toEqual(ngn(50_000));
    expect(sts.shortfall).toBeUndefined();
    expect(sts.perDay).toEqual({ amount: ngn(8_350), days: 20, until: "2026-11-25" });
  });

  it("the timeline matches the PRD table row for row", () => {
    const f = forecast(workedExample(), "cautious");
    expect(f.total).toEqual(ngn(500_000));
    expect(f.reserved).toEqual(ngn(200_000));
    expect(f.available).toEqual(ngn(300_000));
    expect(rowsOf(workedExample())).toEqual([
      ["2026-11-07", "Electricity", -20_000, 280_000],
      ["2026-11-10", "Freelance payment", 0, 280_000],
      ["2026-11-15", "Subscription", -8_000, 272_000],
      ["2026-11-19", "Rent", 0, 272_000],
      ["2026-11-20", "Internet", -25_000, 247_000],
      ["2026-11-22", "Loan repayment", -30_000, 217_000],
      ["2026-11-25", "Salary", 400_000, 617_000],
    ]);
    const freelance = f.entries.find((e) => e.ruleId === "freelance")!;
    expect(freelance).toMatchObject({ excluded: "mode", certainty: "estimated", amount: ngn(150_000) });
    const rent = f.entries.find((e) => e.ruleId === "rent")!;
    expect(rent).toMatchObject({ amount: ngn(-200_000), fromReservation: ngn(200_000) });
  });

  it("the last timeline row equals P(90) — FLT-FCT-01", () => {
    const f = forecast(workedExample(), "cautious");
    expect(f.days).toHaveLength(91);
    expect(f.days[0]).toEqual({ date: "2026-11-05", balance: ngn(300_000) });
    expect(f.days[90].date).toBe("2027-02-03");
    expect(f.entries.at(-1)!.running).toEqual(f.days[90].balance);
    expect(f.milestones[90]).toEqual(f.days[90].balance);
  });

  it("milestones are P(7), P(14), P(30), P(60), P(90) — FLT-FCT-05", () => {
    const f = forecast(workedExample(), "cautious");
    expect(f.milestones).toEqual({ 7: ngn(280_000), 14: ngn(272_000), 30: ngn(617_000), 60: ngn(617_000), 90: ngn(617_000) });
    for (const n of [7, 14, 30, 60, 90] as const) expect(f.milestones[n]).toEqual(f.days[n].balance);
  });

  it("Expected mode counts the estimated freelance payment; Safe-to-Spend still does not (D1)", () => {
    const f = forecast(workedExample(), "expected");
    expect(f.entries.find((e) => e.ruleId === "freelance")).toMatchObject({ effect: ngn(150_000), excluded: undefined });
    expect(f.lowest).toEqual({ date: "2026-11-07", balance: ngn(280_000) });
    expect(safeToSpend(workedExample()).total).toEqual(ngn(167_000));
  });
});

describe("modes — FLT-FCT-02", () => {
  it("Cautious counts confirmed only; Expected adds estimated; Optimistic adds uncertain", () => {
    const input: ForecastInput = {
      ...workedExample(),
      incomes: (["confirmed", "estimated", "uncertain"] as const).map((certainty, i) => ({
        id: certainty, name: certainty, accountId: "current", amount: ngn(1_000 * 10 ** i),
        schedule: { kind: "once", date: d("2026-11-06") }, certainty,
      })),
    };
    expect(forecast(input, "cautious").milestones[7].amountMinor - forecast({ ...input, incomes: [] }, "cautious").milestones[7].amountMinor).toBe(1_000_00);
    expect(forecast(input, "expected").milestones[7].amountMinor - forecast({ ...input, incomes: [] }, "expected").milestones[7].amountMinor).toBe(11_000_00);
    expect(forecast(input, "optimistic").milestones[7].amountMinor - forecast({ ...input, incomes: [] }, "optimistic").milestones[7].amountMinor).toBe(111_000_00);
  });
});

describe("named scenarios", () => {
  it("negative dip: Safe-to-Spend floors at ₦0 and names the shortfall", () => {
    const input: ForecastInput = {
      ...workedExample(),
      expenses: [...workedExample().expenses, { id: "car", name: "Car repair", accountId: "current", amount: ngn(300_000), schedule: { kind: "once", date: d("2026-11-21") } }],
    };
    const sts = safeToSpend(input);
    expect(sts.lowest).toEqual({ date: "2026-11-22", balance: ngn(-83_000) });
    expect(sts.total).toEqual(ngn(0));
    expect(sts.shortfall).toEqual(ngn(133_000));
    expect(sts.perDay).toEqual({ amount: ngn(0), days: 20, until: "2026-11-25" });
  });

  it("no confirmed income within 90 days: no per-day figure", () => {
    const input: ForecastInput = { ...workedExample(), incomes: workedExample().incomes.filter((i) => i.certainty !== "confirmed") };
    const sts = safeToSpend(input);
    expect(sts.perDay).toBeUndefined();
    expect(sts.total).toEqual(ngn(167_000));
  });

  it("confirmed income due today does not count as the next income for the per-day figure", () => {
    const input: ForecastInput = {
      ...workedExample(),
      incomes: [...workedExample().incomes, { id: "today", name: "Paid today", accountId: "current", amount: ngn(10_000), schedule: { kind: "once", date: d("2026-11-05") }, certainty: "confirmed" }],
    };
    expect(safeToSpend(input).perDay).toMatchObject({ days: 20, until: "2026-11-25" });
    expect(forecast(input, "cautious").days[0].balance).toEqual(ngn(310_000));
  });

  it("per-day rounds down, so the daily figure never overstates", () => {
    const input: ForecastInput = { ...workedExample(), buffer: money(50_000_00 - 1, "NGN") };
    expect(safeToSpend(input).perDay!.amount).toEqual(money(Math.floor((167_000_00 + 1) / 20), "NGN"));
  });

  it("reserved rent: a reservation smaller than the bill only covers its part, then runs out", () => {
    const input: ForecastInput = {
      ...workedExample(),
      reservations: [{ commitmentId: "rent", accountId: "current", amount: ngn(150_000) }],
      expenses: workedExample().expenses.map((e) => (e.id === "rent" ? { ...e, schedule: { kind: "custom", dates: [d("2026-11-19"), d("2026-12-19")] } } : e)),
    };
    const rents = forecast(input, "cautious").entries.filter((e) => e.ruleId === "rent");
    expect(rents.map((e) => [e.fromReservation, e.effect])).toEqual([
      [ngn(150_000), ngn(-50_000)],
      [ngn(0), ngn(-200_000)],
    ]);
  });

  it("a reservation for an unlinked commitment lowers available but pays nothing", () => {
    const input: ForecastInput = { ...workedExample(), commitments: [{ id: "rent" }] };
    const f = forecast(input, "cautious");
    expect(f.available).toEqual(ngn(300_000));
    expect(f.entries.find((e) => e.ruleId === "rent")).toMatchObject({ fromReservation: ngn(0), effect: ngn(-200_000) });
  });

  it("multi-currency: USD converts at the stored rate, which is reported", () => {
    const rate = fxRate({ from: "USD", to: "NGN", rate: "1500.5", effectiveDate: d("2026-11-01") });
    const input: ForecastInput = {
      ...workedExample(),
      rates: [rate],
      accounts: [...workedExample().accounts, { id: "dom", balance: usd(100), includeInForecast: true }],
      incomes: [...workedExample().incomes, { id: "client", name: "US client", accountId: "dom", amount: usd(200), schedule: { kind: "once", date: d("2026-11-12") }, certainty: "confirmed" }],
      reservations: [...workedExample().reservations, { commitmentId: "rent", accountId: "dom", amount: usd(10) }],
    };
    const f = forecast(input, "cautious");
    expect(f.total).toEqual(ngn(500_000 + 150_050));
    expect(f.reserved).toEqual(ngn(200_000 + 15_005));
    expect(f.entries.find((e) => e.ruleId === "client")!.amount).toEqual(ngn(300_100));
    expect(f.ratesUsed).toEqual([rate]);
    expect(forecast(workedExample(), "cautious").ratesUsed).toEqual([]);
  });

  it("a foreign currency without a stored rate is an error, not a silent guess", () => {
    const input: ForecastInput = { ...workedExample(), accounts: [...workedExample().accounts, { id: "dom", balance: usd(1), includeInForecast: true }] };
    expect(() => forecast(input, "cautious")).toThrow(/rate.*USD/i);
  });

  it("an account left out of forecasts drops its balance, reservations and items — FLT-ACC-06", () => {
    const input: ForecastInput = {
      ...workedExample(),
      accounts: [...workedExample().accounts, { id: "savings", balance: ngn(1_000_000), includeInForecast: false }],
      reservations: [...workedExample().reservations, { commitmentId: "rent", accountId: "savings", amount: ngn(5_000) }],
      expenses: [...workedExample().expenses, { id: "gym", name: "Gym", accountId: "savings", amount: ngn(9_000), schedule: { kind: "once", date: d("2026-11-08") } }],
    };
    const f = forecast(input, "cautious");
    expect(f.total).toEqual(ngn(500_000));
    expect(f.reserved).toEqual(ngn(200_000));
    expect(f.entries.find((e) => e.ruleId === "gym")).toMatchObject({ excluded: "account-excluded", effect: ngn(0) });
    expect(safeToSpend(input).total).toEqual(ngn(167_000));
  });

  it("an excluded account needs no rate: its items are left off instead of breaking the forecast", () => {
    const input: ForecastInput = {
      ...workedExample(),
      accounts: [...workedExample().accounts, { id: "eur", balance: money(1_000, "EUR"), includeInForecast: false }],
      incomes: [...workedExample().incomes, { id: "eu", name: "EU client", accountId: "eur", amount: money(500, "EUR"), schedule: { kind: "once", date: d("2026-11-12") }, certainty: "confirmed" }],
      expenses: [...workedExample().expenses, { id: "eu-tool", name: "EU tool", accountId: "eur", amount: money(100, "EUR"), schedule: { kind: "once", date: d("2026-11-12") } }],
      reservations: [...workedExample().reservations, { commitmentId: "rent", accountId: "eur", amount: money(100, "EUR") }],
    };
    const f = forecast(input, "cautious");
    expect(f.entries.some((e) => e.ruleId === "eu" || e.ruleId === "eu-tool")).toBe(false);
    expect(f.ratesUsed).toEqual([]);
    expect(safeToSpend(input).total).toEqual(ngn(167_000));
  });

  it("paused expenses disappear from the forecast — FLT-EXP-03", () => {
    const input: ForecastInput = { ...workedExample(), expenses: workedExample().expenses.map((e) => (e.id === "loan" ? { ...e, paused: true } : e)) };
    expect(forecast(input, "cautious").entries.some((e) => e.ruleId === "loan")).toBe(false);
    expect(safeToSpend(input).lowest).toEqual({ date: "2026-11-20", balance: ngn(247_000) });
  });

  it("recurring items repeat across the 90 days", () => {
    const input: ForecastInput = {
      ...workedExample(),
      expenses: [{ id: "data", name: "Data", accountId: "current", amount: ngn(5_000), schedule: { kind: "monthly", start: d("2026-01-01"), day: 31 } }],
      incomes: [], commitments: [], reservations: [],
    };
    const f = forecast(input, "cautious");
    expect(f.entries.map((e) => e.date)).toEqual(["2026-11-30", "2026-12-31", "2027-01-31"]);
    expect(f.days[90].balance).toEqual(ngn(485_000));
  });

  it("same-day items list income before expenses, then by name", () => {
    const input: ForecastInput = {
      ...workedExample(),
      incomes: [{ id: "i", name: "Pay", accountId: "current", amount: ngn(1), schedule: { kind: "once", date: d("2026-11-06") }, certainty: "confirmed" }],
      expenses: ["Zed", "Abe"].map((name) => ({ id: name, name, accountId: "current", amount: ngn(1), schedule: { kind: "once" as const, date: d("2026-11-06") } })),
      commitments: [], reservations: [],
    };
    expect(forecast(input, "cautious").entries.map((e) => e.name)).toEqual(["Pay", "Abe", "Zed"]);
  });

  it("same-day items with the same name are ordered by rule id, in any input order", () => {
    const item = (id: string) => ({ id, name: "Same", accountId: "current", amount: ngn(1), schedule: { kind: "once" as const, date: d("2026-11-06") } });
    const base: ForecastInput = { ...workedExample(), incomes: [], commitments: [], reservations: [] };
    for (const ids of [["b", "a", "c"], ["c", "b", "a"], ["a", "c", "b"]]) {
      expect(forecast({ ...base, expenses: ids.map(item) }, "cautious").entries.map((e) => e.ruleId)).toEqual(["a", "b", "c"]);
    }
  });

  it("rejects amounts in the wrong currency for their account and a buffer outside the base currency", () => {
    const wrong: ForecastInput = { ...workedExample(), expenses: [{ id: "x", name: "x", accountId: "current", amount: usd(1), schedule: { kind: "once", date: d("2026-11-06") } }] };
    expect(() => forecast(wrong, "cautious")).toThrow(/currency/i);
    expect(() => safeToSpend({ ...workedExample(), buffer: usd(1) })).toThrow(/currency/i);
    const orphan: ForecastInput = { ...workedExample(), expenses: [{ id: "x", name: "x", accountId: "nope", amount: ngn(1), schedule: { kind: "once", date: d("2026-11-06") } }] };
    expect(() => forecast(orphan, "cautious")).toThrow(/account/i);
  });
});
