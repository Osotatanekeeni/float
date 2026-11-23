import { forecast, minorExponent, safeToSpend, type CalendarDate, type CurrencyCode } from "@float/engine";
import { STALE_RATE_DAYS, toForecastInput } from "@/lib/snapshot/to-forecast-input";
import type { Snapshot } from "@/lib/snapshot/types";

export type ExcludedReason = "estimated" | "uncertain" | "overdue" | "account-excluded";

export interface BreakdownView {
  currency: string;
  /** Exact engine figures, minor units. */
  steps: {
    totalMinor: number;
    reservedMinor: number;
    availableMinor: number;
    itemsMinor: number;
    lowestMinor: number;
    lowestDate: string;
    bufferMinor: number;
    safeToSpendMinor: number;
  };
  shortfallMinor?: number;
  /** Counted items from today up to and including the lowest day. */
  items: { date: string; name: string; effectMinor: number; amountMinor: number; fromReservationMinor: number }[];
  /** Items after the lowest day: they can't lower it. */
  laterItems: number;
  excluded: { date: string; name: string; amountMinor: number; reason: ExcludedReason }[];
  leftOutAccounts: { name: string; currency: string; reason: "no-rate" | "excluded" }[];
  rates: { from: string; to: string; rate: string; effectiveDate: string; sourceNote: string | null; stale: boolean }[];
  assumptions: { today: string; horizonEnd: string; timezone: string };
  /** The same chain rounded to whole units so every displayed line adds up (see roundLines). */
  display: {
    totalMinor: number;
    reservedMinor: number;
    availableMinor: number;
    itemsMinor: number[];
    lowestMinor: number;
    bufferMinor: number;
    safeToSpendMinor: number;
    shortfallMinor?: number;
  };
}

/** Rounds to a whole unit, half to even, on integers (no floats). */
function roundToUnit(minor: number, unit: number): number {
  const q = Math.floor(minor / unit);
  const r = minor - q * unit;
  const up = r * 2 > unit || (r * 2 === unit && q % 2 !== 0);
  return (up ? q + 1 : q) * unit;
}

/**
 * Lines that add up once rounded: round the running balance after each line and show each line as the
 * difference between neighbours. Each line is then within one unit of its true value, and the lines sum
 * exactly to the rounded total.
 */
export function roundLines(start: number, effects: readonly number[], exponent: number) {
  const unit = 10 ** exponent;
  let running = start;
  let previous = roundToUnit(start, unit);
  const lines = effects.map((effect) => {
    running += effect;
    const rounded = roundToUnit(running, unit);
    const line = rounded - previous;
    previous = rounded;
    return line;
  });
  return { start: roundToUnit(start, unit), lines, end: previous };
}

const trimRate = (rate: string) => (rate.includes(".") ? rate.replace(/0+$/, "").replace(/\.$/, "") : rate);

/** The Safe-to-Spend breakdown (FLT-FCT-08): always Cautious, like the headline (D1). */
export function breakdownView(snapshot: Snapshot): BreakdownView {
  const { input, missingRates } = toForecastInput(snapshot);
  const f = forecast(input, "cautious");
  const sts = safeToSpend(input);
  const lowestDate = sts.lowest.date;
  const counted = f.entries.filter((e) => !e.excluded);
  const items = counted
    .filter((e) => e.date <= lowestDate)
    .map((e) => ({ date: e.date, name: e.name, effectMinor: e.effect.amountMinor, amountMinor: e.amount.amountMinor, fromReservationMinor: e.fromReservation.amountMinor }));
  const itemsMinor = items.reduce((sum, i) => sum + i.effectMinor, 0);

  const excluded = f.entries
    .filter((e) => e.ruleType === "income" && e.excluded)
    .map((e) => ({
      date: e.date,
      name: e.name,
      amountMinor: e.amount.amountMinor,
      reason: (e.excluded === "account-excluded" ? "account-excluded" : e.status === "overdue" ? "overdue" : e.certainty === "uncertain" ? "uncertain" : "estimated") as ExcludedReason,
    }));

  const today = input.today;
  const staleBefore = new Date(`${today}T00:00:00Z`);
  staleBefore.setUTCDate(staleBefore.getUTCDate() - STALE_RATE_DAYS);
  const rates = f.ratesUsed.map((r) => {
    const stored = snapshot.rates.find((s) => s.from === r.from && s.to === r.to);
    return {
      from: r.from,
      to: r.to,
      rate: trimRate(r.rate),
      effectiveDate: r.effectiveDate,
      sourceNote: stored?.sourceNote ?? null,
      stale: r.effectiveDate < staleBefore.toISOString().slice(0, 10),
    };
  });

  const leftOutAccounts = snapshot.accounts
    .filter((a) => !a.includeInForecast || missingRates.includes(a.currency))
    .map((a) => ({ name: a.name, currency: a.currency, reason: (a.includeInForecast ? "no-rate" : "excluded") as "no-rate" | "excluded" }));

  // One rounded chain: total, minus reserved, each item, minus buffer.
  const exponent = minorExponent(input.baseCurrency as CurrencyCode);
  const chain = roundLines(f.total.amountMinor, [-f.reserved.amountMinor, ...items.map((i) => i.effectMinor), -input.buffer.amountMinor], exponent);
  const [reservedLine, ...rest] = chain.lines;
  const bufferLine = rest.pop()!;
  const displayAvailable = chain.start + reservedLine;
  const displayLowest = displayAvailable + rest.reduce((a, b) => a + b, 0);
  const headroom = chain.end;

  return {
    currency: input.baseCurrency,
    steps: {
      totalMinor: f.total.amountMinor,
      reservedMinor: f.reserved.amountMinor,
      availableMinor: f.available.amountMinor,
      itemsMinor,
      lowestMinor: sts.lowest.balance.amountMinor,
      lowestDate,
      bufferMinor: sts.buffer.amountMinor,
      safeToSpendMinor: sts.total.amountMinor,
    },
    ...(sts.shortfall && { shortfallMinor: sts.shortfall.amountMinor }),
    items,
    laterItems: counted.length - items.length,
    excluded,
    leftOutAccounts,
    rates,
    assumptions: { today, horizonEnd: f.days.at(-1)!.date as CalendarDate, timezone: snapshot.settings.timezone },
    display: {
      totalMinor: chain.start,
      reservedMinor: -reservedLine,
      availableMinor: displayAvailable,
      itemsMinor: rest,
      lowestMinor: displayLowest,
      bufferMinor: -bufferLine,
      safeToSpendMinor: Math.max(0, headroom),
      ...(headroom < 0 && { shortfallMinor: -headroom }),
    },
  };
}
