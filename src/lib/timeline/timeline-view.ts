import { forecast, type Certainty, type ForecastMode } from "@float/engine";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import type { Snapshot } from "@/lib/snapshot/types";

export interface TimelineItem {
  key: string;
  name: string;
  ruleType: "income" | "expense";
  ruleId: string;
  scheduledDate: string;
  certainty?: Certainty;
  status?: "late" | "overdue";
  /** Signed, base currency. */
  amountMinor: number;
  /** What it does to projected available; zero when not counted or paid from a reservation. */
  effectMinor: number;
  fromReservationMinor: number;
  counted: boolean;
}

export interface TimelineDay {
  date: string;
  items: TimelineItem[];
  /** Projected available at the end of the day: P(d). */
  endBalanceMinor: number;
  flag?: "below-buffer" | "below-zero";
}

export interface TimelineView {
  mode: ForecastMode;
  currency: string;
  bufferMinor: number;
  startingAvailableMinor: number;
  days: TimelineDay[];
  end: { date: string; balanceMinor: number };
}

/** The timeline (FLT-FCT-01) as computed by the engine for one mode, grouped by day. */
export function timelineView(snapshot: Snapshot, mode: ForecastMode): TimelineView {
  const { input } = toForecastInput(snapshot);
  const f = forecast(input, mode);
  const buffer = input.buffer.amountMinor;
  const balanceOn = new Map(f.days.map((d) => [d.date as string, d.balance.amountMinor]));

  const days: TimelineDay[] = [];
  for (const [index, e] of f.entries.entries()) {
    let day = days.at(-1);
    if (day?.date !== e.date) {
      const end = balanceOn.get(e.date)!;
      day = { date: e.date, items: [], endBalanceMinor: end, ...(end < 0 ? { flag: "below-zero" as const } : end < buffer ? { flag: "below-buffer" as const } : {}) };
      days.push(day);
    }
    day.items.push({
      key: `${e.ruleType}:${e.ruleId}:${e.scheduledDate}:${index}`,
      name: e.name,
      ruleType: e.ruleType,
      ruleId: e.ruleId,
      scheduledDate: e.scheduledDate,
      ...(e.certainty && { certainty: e.certainty }),
      ...(e.status && { status: e.status }),
      amountMinor: e.amount.amountMinor,
      effectMinor: e.effect.amountMinor,
      fromReservationMinor: e.fromReservation.amountMinor,
      counted: !e.excluded,
    });
  }
  const last = f.days.at(-1)!;
  return {
    mode,
    currency: input.baseCurrency,
    bufferMinor: buffer,
    startingAvailableMinor: f.available.amountMinor,
    days,
    end: { date: last.date, balanceMinor: last.balance.amountMinor },
  };
}
