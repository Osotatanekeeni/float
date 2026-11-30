import { forecast, safeToSpend } from "@float/engine";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import type { Snapshot } from "@/lib/snapshot/types";

/** What the home screen shows, all computed by the engine (invariant 1), in minor units. */
export interface HomeSummary {
  state: "no-accounts" | "no-plan" | "ready";
  today: string;
  currency: string;
  safeToSpendMinor: number;
  perDay?: { amountMinor: number; days: number; until: string };
  shortfallMinor?: number;
  lowest: { date: string; balanceMinor: number };
  bufferMinor: number;
  totalMinor: number;
  reservedMinor: number;
  availableMinor: number;
  missingRates: { currency: string; accounts: string[] }[];
  staleRates: { currency: string; effectiveDate: string }[];
}

export function homeSummary(snapshot: Snapshot): HomeSummary {
  const { input, missingRates, staleRates } = toForecastInput(snapshot);
  const sts = safeToSpend(input);
  // Total, reserved and available don't depend on the mode; Cautious matches Safe-to-Spend (D1).
  const f = forecast(input, "cautious");
  const hasPlan = snapshot.incomes.length + snapshot.expenses.length + snapshot.commitments.length > 0;
  return {
    state: snapshot.accounts.length === 0 ? "no-accounts" : hasPlan ? "ready" : "no-plan",
    today: snapshot.today,
    currency: input.baseCurrency,
    safeToSpendMinor: sts.total.amountMinor,
    ...(sts.perDay && { perDay: { amountMinor: sts.perDay.amount.amountMinor, days: sts.perDay.days, until: sts.perDay.until } }),
    ...(sts.shortfall && { shortfallMinor: sts.shortfall.amountMinor }),
    lowest: { date: sts.lowest.date, balanceMinor: sts.lowest.balance.amountMinor },
    bufferMinor: sts.buffer.amountMinor,
    totalMinor: f.total.amountMinor,
    reservedMinor: f.reserved.amountMinor,
    availableMinor: f.available.amountMinor,
    missingRates: missingRates.map((currency) => ({
      currency,
      accounts: snapshot.accounts.filter((a) => a.includeInForecast && a.currency === currency).map((a) => a.name),
    })),
    staleRates: staleRates.map((r) => ({ currency: r.from, effectiveDate: String(r.effectiveDate) })),
  };
}
