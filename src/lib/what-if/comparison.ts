import { calendarDate, compareScenario, type ForecastMode, type ScenarioChange } from "@float/engine";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import type { Snapshot } from "@/lib/snapshot/types";

export interface ComparisonView {
  currency: string;
  verdict: { kind: "affordable" | "close-to-buffer" | "not-affordable"; sentence: string };
  safeToSpend: { realMinor: number; scenarioMinor: number; deltaMinor: number };
  lowest: { real: { date: string; balanceMinor: number }; scenario: { date: string; balanceMinor: number }; deltaMinor: number };
  milestones: { days: 7 | 14 | 30 | 60 | 90; realMinor: number; scenarioMinor: number; deltaMinor: number }[];
  bufferMinor: number;
  real: number[];
  scenario: number[];
  dates: string[];
  stale: number[];
}

/**
 * A saved scenario re-runs against today's data (SIM-05). A one-off purchase whose date has passed
 * would otherwise fall outside the forecast and vanish, so it counts today instead.
 */
export function bringForward(changes: readonly ScenarioChange[], today: string): ScenarioChange[] {
  return changes.map((c) => (c.type === "add-expense" && c.date < today ? { ...c, date: calendarDate(today) } : c));
}

/** Real against scenario, all computed by the engine in the browser (SIM-02, 03). */
export function comparisonView(snapshot: Snapshot, changes: readonly ScenarioChange[], mode: ForecastMode): ComparisonView {
  const { input } = toForecastInput(snapshot);
  const c = compareScenario(input, bringForward(changes, String(snapshot.today)), mode);
  const currency = input.baseCurrency;
  const money = (minor: number) => formatMoney(minor, currency);
  const v = c.verdict;
  const lowest = `${money(v.lowest.balance.amountMinor)} on ${formatDay(v.lowest.date)}`;
  const sentence =
    v.kind === "affordable"
      ? `Affordable: you stay above your buffer for the next 90 days. Your lowest point would be ${lowest}.`
      : v.kind === "close-to-buffer"
        ? `Affordable, but close: you come within 20% of your buffer. Your lowest point would be ${lowest}.`
        : `Not affordable: you would drop below your buffer, first on ${formatDay(v.firstBelowBuffer)}. Your lowest point would be ${lowest}.`;
  const scenarioBuffer = c.scenario.safeToSpend.buffer.amountMinor;
  return {
    currency,
    verdict: { kind: v.kind, sentence },
    safeToSpend: { realMinor: c.real.safeToSpend.total.amountMinor, scenarioMinor: c.scenario.safeToSpend.total.amountMinor, deltaMinor: c.deltas.safeToSpend.amountMinor },
    lowest: {
      real: { date: c.real.forecast.lowest.date, balanceMinor: c.real.forecast.lowest.balance.amountMinor },
      scenario: { date: c.scenario.forecast.lowest.date, balanceMinor: c.scenario.forecast.lowest.balance.amountMinor },
      deltaMinor: c.deltas.lowest.amountMinor,
    },
    milestones: ([7, 14, 30, 60, 90] as const).map((n) => ({
      days: n,
      realMinor: c.real.forecast.milestones[n].amountMinor,
      scenarioMinor: c.scenario.forecast.milestones[n].amountMinor,
      deltaMinor: c.deltas.milestones[n].amountMinor,
    })),
    bufferMinor: scenarioBuffer,
    real: c.real.forecast.days.map((d) => d.balance.amountMinor),
    scenario: c.scenario.forecast.days.map((d) => d.balance.amountMinor),
    dates: c.real.forecast.days.map((d) => d.date),
    stale: c.stale.map((s) => s.index),
  };
}
