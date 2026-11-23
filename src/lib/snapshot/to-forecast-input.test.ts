import { describe, expect, it } from "vitest";
import { forecast, money, safeToSpend } from "@float/engine";
import { toForecastInput } from "./to-forecast-input";
import type { Snapshot } from "./types";

const ngn = (major: number) => major * 100;
const ids = { current: "acc-current", dom: "acc-dom", savings: "acc-savings" };

// The PRD worked example, as the server would serve it.
function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    asOf: "2026-11-05T08:00:00.000Z",
    today: "2026-11-05",
    settings: { baseCurrency: "NGN", timezone: "Africa/Lagos", bufferMinor: ngn(50_000), defaultMode: "cautious" },
    accounts: [{ id: ids.current, name: "Current", type: "bank", currency: "NGN", balanceMinor: ngn(500_000), includeInForecast: true }],
    rates: [],
    incomes: [
      { id: "freelance", name: "Freelance payment", accountId: ids.current, amountMinor: ngn(150_000), certainty: "estimated", schedule: { kind: "once", date: "2026-11-10" }, trackedFrom: "2026-11-01" },
      { id: "salary", name: "Salary", accountId: ids.current, amountMinor: ngn(400_000), certainty: "confirmed", schedule: { kind: "once", date: "2026-11-25" }, trackedFrom: "2026-11-01" },
    ],
    expenses: [
      { id: "electricity", name: "Electricity", accountId: ids.current, amountMinor: ngn(20_000), kind: "bill", paused: false, schedule: { kind: "once", date: "2026-11-07" }, trackedFrom: "2026-11-01" },
      { id: "subscription", name: "Subscription", accountId: ids.current, amountMinor: ngn(8_000), kind: "subscription", paused: false, schedule: { kind: "once", date: "2026-11-15" }, trackedFrom: "2026-11-01" },
      { id: "rent", name: "Rent", accountId: ids.current, amountMinor: ngn(200_000), kind: "bill", paused: false, schedule: { kind: "once", date: "2026-11-19" }, trackedFrom: "2026-11-01" },
      { id: "internet", name: "Internet", accountId: ids.current, amountMinor: ngn(25_000), kind: "bill", paused: false, schedule: { kind: "once", date: "2026-11-20" }, trackedFrom: "2026-11-01" },
      { id: "loan", name: "Loan repayment", accountId: ids.current, amountMinor: ngn(30_000), kind: "debt", paused: false, schedule: { kind: "once", date: "2026-11-22" }, trackedFrom: "2026-11-01" },
    ],
    occurrences: [],
    commitments: [{ id: "rent-reserve", name: "Rent", targetMinor: ngn(200_000), targetDate: null, linkedExpenseRuleId: "rent" }],
    reservations: [{ commitmentId: "rent-reserve", accountId: ids.current, amountMinor: ngn(200_000) }],
    ...overrides,
  };
}

describe("toForecastInput()", () => {
  it("served as a snapshot, the worked example still gives ₦167,000 (FLT-FCT-07)", () => {
    const { input, missingRates, staleRates } = toForecastInput(snapshot());
    expect(safeToSpend(input).total).toEqual(money(ngn(167_000), "NGN"));
    expect(missingRates).toEqual([]);
    expect(staleRates).toEqual([]);
  });

  it("converts minor units to engine money in each account's currency", () => {
    const { input } = toForecastInput(snapshot());
    expect(input.accounts[0].balance).toEqual(money(ngn(500_000), "NGN"));
    expect(input.buffer).toEqual(money(ngn(50_000), "NGN"));
    expect(input.expenses.find((e) => e.id === "rent")).toMatchObject({ amount: money(ngn(200_000), "NGN"), trackedFrom: "2026-11-01", paused: false });
  });

  it("maps stored occurrence statuses onto engine records", () => {
    const { input } = toForecastInput(
      snapshot({
        occurrences: [
          { ruleType: "income", ruleId: "salary", scheduledDate: "2026-11-25", status: "late", actualDate: "2026-12-02", overrideAmountMinor: null, overrideCertainty: null },
          { ruleType: "expense", ruleId: "loan", scheduledDate: "2026-11-22", status: "paid", actualDate: "2026-11-05", overrideAmountMinor: null, overrideCertainty: null },
          { ruleType: "expense", ruleId: "electricity", scheduledDate: "2026-11-07", status: "overdue", actualDate: null, overrideAmountMinor: ngn(23_000), overrideCertainty: null },
          { ruleType: "income", ruleId: "freelance", scheduledDate: "2026-11-10", status: "late", actualDate: null, overrideAmountMinor: null, overrideCertainty: "confirmed" },
        ],
      }),
    );
    expect(input.occurrences).toEqual([
      { ruleType: "income", ruleId: "salary", scheduledDate: "2026-11-25", status: "late", rescheduledTo: "2026-12-02" },
      { ruleType: "expense", ruleId: "loan", scheduledDate: "2026-11-22", status: "paid" },
      { ruleType: "expense", ruleId: "electricity", scheduledDate: "2026-11-07", status: "expected", overrideAmount: money(ngn(23_000), "NGN") },
      { ruleType: "income", ruleId: "freelance", scheduledDate: "2026-11-10", status: "expected", overrideCertainty: "confirmed" },
    ]);
    expect(() => forecast(input, "cautious")).not.toThrow();
  });

  it("drops records for rules the snapshot doesn't have", () => {
    const { input } = toForecastInput(
      snapshot({ occurrences: [{ ruleType: "income", ruleId: "gone", scheduledDate: "2026-11-25", status: "missed", actualDate: null, overrideAmountMinor: ngn(1), overrideCertainty: null }] }),
    );
    expect(input.occurrences).toEqual([]);
  });

  it("uses each currency's rate to the base currency and flags rates older than 7 days", () => {
    const usd = { id: ids.dom, name: "Dom", type: "foreign" as const, currency: "USD", balanceMinor: 100_00, includeInForecast: true };
    const fresh = toForecastInput(snapshot({ accounts: [...snapshot().accounts, usd], rates: [{ from: "USD", to: "NGN", rate: "1500.00000000", effectiveDate: "2026-10-29", sourceNote: null }] }));
    expect(fresh.input.rates).toEqual([{ from: "USD", to: "NGN", rate: "1500.00000000", effectiveDate: "2026-10-29" }]);
    expect(fresh.staleRates).toEqual([]);
    expect(forecast(fresh.input, "cautious").total).toEqual(money(ngn(650_000), "NGN"));

    const stale = toForecastInput(snapshot({ accounts: [...snapshot().accounts, usd], rates: [{ from: "USD", to: "NGN", rate: "1500", effectiveDate: "2026-10-28", sourceNote: "Bank app" }] }));
    expect(stale.staleRates).toEqual([{ from: "USD", to: "NGN", rate: "1500", effectiveDate: "2026-10-28", sourceNote: "Bank app" }]);
  });

  it("leaves out accounts whose currency has no rate, and names the missing rate", () => {
    const usd = { id: ids.dom, name: "Dom", type: "foreign" as const, currency: "USD", balanceMinor: 100_00, includeInForecast: true };
    const excludedEur = { id: "acc-eur", name: "Euro", type: "foreign" as const, currency: "EUR", balanceMinor: 1, includeInForecast: false };
    const { input, missingRates } = toForecastInput(
      snapshot({
        accounts: [...snapshot().accounts, usd, excludedEur],
        incomes: [...snapshot().incomes, { id: "client", name: "US client", accountId: ids.dom, amountMinor: 50_00, certainty: "confirmed", schedule: { kind: "once", date: "2026-11-12" }, trackedFrom: "2026-11-01" }],
      }),
    );
    expect(missingRates).toEqual(["USD"]);
    expect(input.accounts.find((a) => a.id === ids.dom)!.includeInForecast).toBe(false);
    const f = forecast(input, "cautious");
    expect(f.total).toEqual(money(ngn(500_000), "NGN"));
    expect(f.entries.some((e) => e.ruleId === "client")).toBe(false);
  });

  it("an amount in the wrong currency still can't slip through: rule amounts take the account's currency", () => {
    const { input } = toForecastInput(snapshot({ accounts: [{ ...snapshot().accounts[0], currency: "USD" }], rates: [{ from: "USD", to: "NGN", rate: "1", effectiveDate: "2026-11-05", sourceNote: null }] }));
    expect(input.incomes.every((i) => i.amount.currency === "USD")).toBe(true);
  });
});

describe("toSchedule()", () => {
  it("rebuilds every schedule kind with checked dates", async () => {
    const { toSchedule } = await import("./to-forecast-input");
    expect(toSchedule({ kind: "weekly", start: "2026-11-06", end: "2027-01-01" })).toEqual({ kind: "weekly", start: "2026-11-06", end: "2027-01-01" });
    expect(toSchedule({ kind: "monthly", start: "2026-11-01", day: 31 })).toEqual({ kind: "monthly", start: "2026-11-01", day: 31 });
    expect(toSchedule({ kind: "monthly", start: "2026-11-01", end: "2027-11-01", day: "last-working-day" })).toMatchObject({ end: "2027-11-01" });
    expect(toSchedule({ kind: "custom", dates: ["2026-11-10"] })).toEqual({ kind: "custom", dates: ["2026-11-10"] });
    expect(() => toSchedule({ kind: "once", date: "2026-02-30" })).toThrow(/date/i);
  });
});
