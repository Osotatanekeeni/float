import { forecast } from "@float/engine";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import type { Snapshot } from "@/lib/snapshot/types";

export interface BufferCrossing {
  /** The first day of a run below the buffer: the alert's identity (once per crossing date, FLT-FCT-06). */
  date: string;
  lowestMinor: number;
  lowestDate: string;
  bufferMinor: number;
  currency: string;
}

/** Each day the Cautious forecast drops from at-or-above the buffer to below it, with that dip's lowest point. */
export function bufferCrossings(snapshot: Snapshot): BufferCrossing[] {
  const { input } = toForecastInput(snapshot);
  const buffer = input.buffer.amountMinor;
  if (buffer <= 0 && snapshot.accounts.length === 0) return [];
  const days = forecast(input, "cautious").days;
  const out: BufferCrossing[] = [];
  let current: BufferCrossing | undefined;
  days.forEach((day, i) => {
    const below = day.balance.amountMinor < buffer;
    const wasBelow = i > 0 && days[i - 1].balance.amountMinor < buffer;
    if (below && !wasBelow) {
      current = { date: day.date, lowestMinor: day.balance.amountMinor, lowestDate: day.date, bufferMinor: buffer, currency: input.baseCurrency };
      out.push(current);
    } else if (below && current && day.balance.amountMinor < current.lowestMinor) {
      current.lowestMinor = day.balance.amountMinor;
      current.lowestDate = day.date;
    }
  });
  return out;
}
