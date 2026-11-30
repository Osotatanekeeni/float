"use client";

import { useMemo, useState } from "react";
import type { ForecastMode } from "@float/engine";
import { StatusPill } from "@/components/ui/status-pill";
import { formatDay } from "@/lib/format-date";
import { formatMoney, formatSignedMoney } from "@/lib/format-money";
import type { Snapshot } from "@/lib/snapshot/types";
import { timelineView, type TimelineItem } from "@/lib/timeline/timeline-view";
import { ForecastChart } from "./forecast-chart";
import { OccurrenceActions } from "./occurrence-actions";
import { cn } from "@/lib/utils";

const MODES: { value: ForecastMode; label: string; hint: string }[] = [
  { value: "cautious", label: "Cautious", hint: "Confirmed only" },
  { value: "expected", label: "Expected", hint: "Adds estimated" },
  { value: "optimistic", label: "Optimistic", hint: "Adds uncertain" },
];
const modeLabel = (mode: ForecastMode) => MODES.find((m) => m.value === mode)!.label;
const certaintyLabel = { confirmed: "Confirmed", estimated: "Estimated", uncertain: "Uncertain" } as const;

function weekday(date: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function Row({ item, mode, currency, readOnly }: { item: TimelineItem; mode: ForecastMode; currency: string; readOnly?: boolean }) {
  return (
    <li
      className={cn(
        "flex items-start justify-between gap-3 rounded-input border px-3 py-2.5",
        item.counted ? "border-line bg-surface" : "border-dashed border-line-strong bg-transparent text-ink-muted",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className={cn("font-medium", item.counted ? "text-ink" : "text-ink-2")}>{item.name}</span>
        <span className="flex flex-wrap gap-1.5">
          {item.certainty ? (
            <StatusPill state={item.certainty === "confirmed" ? "income" : "planned"}>{certaintyLabel[item.certainty]}</StatusPill>
          ) : null}
          {item.status === "late" ? <StatusPill state="caution">Late, was {formatDay(item.scheduledDate)}</StatusPill> : null}
          {item.status === "overdue" ? <StatusPill state="caution">Overdue since {formatDay(item.scheduledDate)}</StatusPill> : null}
          {item.counted ? null : <StatusPill state="info">Not counted in {modeLabel(mode)}</StatusPill>}
          {item.fromReservationMinor > 0 ? <StatusPill state="available">Paid from reserved money</StatusPill> : null}
        </span>
        {readOnly ? null : <OccurrenceActions item={item} />}
      </div>
      <span className={cn("money shrink-0 font-semibold", item.amountMinor > 0 && item.counted ? "text-status-income-ink" : "text-ink")}>
        {formatSignedMoney(item.amountMinor, currency)}
      </span>
    </li>
  );
}

/**
 * The 90-day timeline (FLT-FCT-01, 02, 03). The engine runs here in the browser, so switching mode
 * recalculates at once with no request (FLT-FCT-10).
 */
export function Timeline({ snapshot, readOnly }: { snapshot: Snapshot; readOnly?: boolean }) {
  const [mode, setMode] = useState<ForecastMode>(snapshot.settings.defaultMode);
  const [show, setShow] = useState<"list" | "chart">("list");
  const view = useMemo(() => timelineView(snapshot, mode), [snapshot, mode]);
  const money = (minor: number) => formatMoney(minor, view.currency);

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink-2">Which income to count</legend>
        <div className="grid grid-cols-3 gap-1 rounded-card bg-surface-2 p-1">
          {MODES.map((m) => (
            <label
              key={m.value}
              className={cn(
                "flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-input px-2 py-1.5 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
                mode === m.value ? "bg-surface text-ink shadow-card" : "text-ink-2",
              )}
            >
              <input type="radio" name="mode" value={m.value} checked={mode === m.value} onChange={() => setMode(m.value)} className="sr-only" />
              <span className="text-sm font-semibold">{m.label}</span>
              <span className="text-[0.6875rem] leading-tight">{m.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <dl className="grid grid-cols-2 gap-3 rounded-card border border-line bg-surface p-4">
        <div className="flex flex-col">
          <dt className="text-xs text-ink-2">Available today</dt>
          <dd className="money text-lg font-semibold text-ink">{money(view.startingAvailableMinor)}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-xs text-ink-2">In 90 days, {formatDay(view.end.date, { year: true })}</dt>
          <dd className="money text-lg font-semibold text-ink">{money(view.end.balanceMinor)}</dd>
        </div>
        <div className="col-span-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 text-[0.8125rem] text-ink-2">
          <span>
            Total <span className="money font-semibold text-ink">{money(view.totalMinor)}</span>
          </span>
          <span>
            Reserved <span className="money font-semibold text-ink">{money(view.reservedMinor)}</span>
          </span>
        </div>
      </dl>

      <div role="group" aria-label="Show as" className="grid grid-cols-2 gap-1 rounded-card bg-surface-2 p-1">
        {(["list", "chart"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={show === v}
            onClick={() => setShow(v)}
            className={cn("min-h-11 rounded-input text-sm font-semibold", show === v ? "bg-surface text-ink shadow-card" : "text-ink-2")}
          >
            {v === "list" ? "List" : "Chart"}
          </button>
        ))}
      </div>

      {show === "chart" ? (
        <ForecastChart key={mode} view={view} />
      ) : view.days.length === 0 ? (
        <p className="rounded-card border border-line bg-surface p-4 text-ink-2">
          Nothing scheduled in the next 90 days. Add income and bills to see how your money moves.
        </p>
      ) : (
        <ol aria-label="Next 90 days" className="flex flex-col gap-4">
          {view.days.map((day) => (
            <li key={day.date} aria-labelledby={`day-${day.date}`} className="flex flex-col gap-2">
              <h2 id={`day-${day.date}`} className="text-sm font-semibold text-ink-2">
                {weekday(day.date)} {formatDay(day.date)}
              </h2>
              <ul className="flex flex-col gap-2">
                {day.items.map((item) => (
                  <Row key={item.key} item={item} mode={view.mode} currency={view.currency} readOnly={readOnly} />
                ))}
              </ul>
              <p className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-ink-2">
                <span>
                  Projected available <span className="money font-semibold text-ink">{money(day.endBalanceMinor)}</span>
                </span>
                {day.flag === "below-zero" ? (
                  <StatusPill state="shortfall">Below zero</StatusPill>
                ) : day.flag === "below-buffer" ? (
                  <StatusPill state="caution">Below your buffer</StatusPill>
                ) : null}
              </p>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-ink-2">An estimate based on your data, not financial advice.</p>
    </div>
  );
}

