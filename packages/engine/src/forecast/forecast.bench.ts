import { describe, expect, test } from "vitest";
import { calendarDate as d } from "../dates";
import { money } from "../money";
import type { Schedule } from "../schedule";
import { forecast, safeToSpend } from "./forecast";
import type { ForecastInput } from "./types";

// FLT-FCT-10: under 50 ms for 20 accounts and 200 rules. Run with `pnpm bench`.
const kinds: Schedule[] = [
  { kind: "daily", start: d("2020-01-01") },
  { kind: "weekly", start: d("2020-01-02") },
  { kind: "biweekly", start: d("2020-01-02") },
  { kind: "monthly", start: d("2020-01-01"), day: 31 },
  { kind: "monthly", start: d("2020-01-01"), day: "last-working-day" },
];

function plan(): ForecastInput {
  const accountId = (i: number) => `a${i % 20}`;
  return {
    today: d("2026-11-05"),
    baseCurrency: "NGN",
    buffer: money(0, "NGN"),
    rates: [],
    commitments: [],
    reservations: [],
    accounts: Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, balance: money(1e8, "NGN"), includeInForecast: true })),
    incomes: Array.from({ length: 50 }, (_, i) => ({ id: `i${i}`, name: `Income ${i}`, accountId: accountId(i), amount: money(1000, "NGN"), schedule: { ...kinds[i % 5] }, certainty: "confirmed" as const })),
    expenses: Array.from({ length: 150 }, (_, i) => ({ id: `e${i}`, name: `Expense ${i}`, accountId: accountId(i), amount: money(1000, "NGN"), schedule: { ...kinds[i % 5] } })),
  };
}

const BUDGET_MS = 50;

describe("forecast and Safe-to-Spend, 20 accounts and 200 rules", () => {
  test("cold: new rule objects, nothing cached", async ({ bench }) => {
    const result = await bench("cold", () => {
      const input = plan();
      forecast(input, "expected");
      safeToSpend(input);
    }).run();
    expect(result.latency.p75).toBeLessThan(BUDGET_MS);
  });

  test("warm: an edit that keeps the rules (simulator)", async ({ bench }) => {
    const input = plan();
    const result = await bench("warm", () => {
      forecast(input, "optimistic");
      safeToSpend(input);
    }).run();
    expect(result.latency.p75).toBeLessThan(BUDGET_MS);
  });
});
