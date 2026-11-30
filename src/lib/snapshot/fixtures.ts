import type { Snapshot } from "./types";

const ngn = (major: number) => major * 100;

/** The PRD worked example (Nov 5, buffer ₦50,000) as the server would serve it. Used by tests. */
export const fixtureIds = { current: "acc-current", dom: "acc-dom", savings: "acc-savings" };

export function snapshotFixture(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    asOf: "2026-11-05T08:00:00.000Z",
    today: "2026-11-05",
    settings: { baseCurrency: "NGN", timezone: "Africa/Lagos", bufferMinor: ngn(50_000), defaultMode: "cautious" },
    accounts: [{ id: fixtureIds.current, name: "Current", type: "bank", currency: "NGN", balanceMinor: ngn(500_000), includeInForecast: true }],
    rates: [],
    incomes: [
      { id: "freelance", name: "Freelance payment", accountId: fixtureIds.current, amountMinor: ngn(150_000), certainty: "estimated", schedule: { kind: "once", date: "2026-11-10" }, trackedFrom: "2026-11-01" },
      { id: "salary", name: "Salary", accountId: fixtureIds.current, amountMinor: ngn(400_000), certainty: "confirmed", schedule: { kind: "once", date: "2026-11-25" }, trackedFrom: "2026-11-01" },
    ],
    expenses: [
      { id: "electricity", name: "Electricity", accountId: fixtureIds.current, amountMinor: ngn(20_000), kind: "bill", paused: false, schedule: { kind: "once", date: "2026-11-07" }, trackedFrom: "2026-11-01" },
      { id: "subscription", name: "Subscription", accountId: fixtureIds.current, amountMinor: ngn(8_000), kind: "subscription", paused: false, schedule: { kind: "once", date: "2026-11-15" }, trackedFrom: "2026-11-01" },
      { id: "rent", name: "Rent", accountId: fixtureIds.current, amountMinor: ngn(200_000), kind: "bill", paused: false, schedule: { kind: "once", date: "2026-11-19" }, trackedFrom: "2026-11-01" },
      { id: "internet", name: "Internet", accountId: fixtureIds.current, amountMinor: ngn(25_000), kind: "bill", paused: false, schedule: { kind: "once", date: "2026-11-20" }, trackedFrom: "2026-11-01" },
      { id: "loan", name: "Loan repayment", accountId: fixtureIds.current, amountMinor: ngn(30_000), kind: "debt", paused: false, schedule: { kind: "once", date: "2026-11-22" }, trackedFrom: "2026-11-01" },
    ],
    occurrences: [],
    commitments: [{ id: "rent-reserve", name: "Rent", targetMinor: ngn(200_000), targetDate: null, linkedExpenseRuleId: "rent" }],
    reservations: [{ commitmentId: "rent-reserve", accountId: fixtureIds.current, amountMinor: ngn(200_000) }],
    ...overrides,
  };
}

