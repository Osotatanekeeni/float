"use client";

import { curveMonotoneX } from "@visx/curve";
import { scaleLinear } from "@visx/scale";
import { AreaClosed, LinePath } from "@visx/shape";
import { useId, useRef, useState } from "react";
import { StatusPill } from "@/components/ui/status-pill";
import { formatDay } from "@/lib/format-date";
import { formatMoney, formatSignedMoney } from "@/lib/format-money";
import type { TimelineView } from "@/lib/timeline/timeline-view";

// Drawn in a fixed coordinate space and stretched to the container; strokes don't scale, and every
// label is HTML outside the SVG so text never distorts.
const W = 360;
const H = 180;
const PAD = 8;

/**
 * 90 days of projected available with the buffer line (FLT-FCT-04) and the 7/14/30/60/90-day
 * figures (FLT-FCT-05). Tapping the chart, or moving the day slider, shows that day's items.
 */
export function ForecastChart({ view }: { view: TimelineView }) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [index, setIndex] = useState(() => view.daily.findIndex((d) => d.date === view.lowest.date));
  const money = (minor: number) => formatMoney(minor, view.currency);

  const values = view.daily.map((d) => d.balanceMinor);
  const lo = Math.min(...values, view.bufferMinor, 0);
  const hi = Math.max(...values, view.bufferMinor);
  const span = hi - lo || 1;
  const x = scaleLinear({ domain: [0, view.daily.length - 1], range: [PAD, W - PAD] });
  const y = scaleLinear({ domain: [lo - span * 0.05, hi + span * 0.05], range: [H - PAD, PAD] });
  const points = view.daily.map((d, i) => ({ i, v: d.balanceMinor }));

  const selected = view.daily[index] ?? view.daily[0];
  const dayItems = view.days.find((d) => d.date === selected.date)?.items ?? [];
  const belowBuffer = selected.balanceMinor < view.bufferMinor;

  const pick = (clientX: number) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const ratio = (clientX - box.left) / box.width;
    setIndex(Math.max(0, Math.min(view.daily.length - 1, Math.round(x.invert(ratio * W)))));
  };

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Projected available" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {view.milestones.map((m) => (
          <li key={m.days} className="flex min-w-0 flex-col rounded-input bg-surface-2 px-2.5 py-2">
            <span className="text-xs text-ink-2">In {m.days} days</span>
            <span className="money truncate text-sm font-semibold text-ink">{money(m.balanceMinor)}</span>
          </li>
        ))}
        <li
          className={
            view.lowest.balanceMinor < view.bufferMinor
              ? "flex min-w-0 flex-col rounded-input bg-status-caution px-2.5 py-2 text-status-caution-ink"
              : "flex min-w-0 flex-col rounded-input bg-surface-2 px-2.5 py-2 text-ink"
          }
        >
          <span className="text-xs">Lowest, {formatDay(view.lowest.date)}</span>
          <span className="money truncate text-sm font-semibold">{money(view.lowest.balanceMinor)}</span>
        </li>
      </ul>

      <figure className="flex flex-col gap-2 rounded-card border border-line bg-surface p-3">
        <figcaption id={`${id}-caption`} className="text-sm text-ink-2">
          Projected available from {money(view.daily[0].balanceMinor)} today to {money(view.end.balanceMinor)} on {formatDay(view.end.date, { year: true })}. Lowest{" "}
          {money(view.lowest.balanceMinor)} on {formatDay(view.lowest.date)}; your buffer is {money(view.bufferMinor)}.
        </figcaption>
        <div className="flex justify-between text-[0.6875rem] text-ink-2">
          <span className="money">{money(hi)}</span>
          <span className="flex items-center gap-1.5">
            <svg aria-hidden width="18" height="4">
              <line x1="0" y1="2" x2="18" y2="2" stroke="var(--accent-text)" strokeWidth="2" strokeDasharray="4 3" />
            </svg>
            Buffer
          </span>
        </div>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-44 w-full touch-none select-none md:h-56"
          role="img"
          aria-labelledby={`${id}-caption`}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerMove={(e) => e.buttons === 1 && pick(e.clientX)}
        >
          <AreaClosed data={points} x={(p) => x(p.i)} y={(p) => y(p.v)} yScale={y} curve={curveMonotoneX} fill="var(--brand-soft)" />
          {lo < 0 ? <line x1={PAD} x2={W - PAD} y1={y(0)} y2={y(0)} stroke="var(--status-shortfall-text)" strokeWidth={1} vectorEffect="non-scaling-stroke" /> : null}
          <line x1={PAD} x2={W - PAD} y1={y(view.bufferMinor)} y2={y(view.bufferMinor)} stroke="var(--accent-text)" strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
          <LinePath data={points} x={(p) => x(p.i)} y={(p) => y(p.v)} curve={curveMonotoneX} stroke="var(--brand-primary)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          <line x1={x(index)} x2={x(index)} y1={PAD} y2={H - PAD} stroke="var(--text-secondary)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="flex justify-between text-[0.6875rem] text-ink-2">
          <span>Today</span>
          <span className="money">{money(lo)}</span>
          <span>{formatDay(view.end.date)}</span>
        </div>
        <label htmlFor={`${id}-day`} className="sr-only">
          Day to look at
        </label>
        <input
          id={`${id}-day`}
          type="range"
          min={0}
          max={view.daily.length - 1}
          value={index}
          onChange={(e) => setIndex(Number(e.target.value))}
          aria-valuetext={`${formatDay(selected.date)}: ${money(selected.balanceMinor)}`}
          className="min-h-11 w-full accent-[var(--brand-primary)]"
        />
      </figure>

      <section aria-live="polite" aria-labelledby={`${id}-day-title`} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${id}-day-title`} className="text-sm font-semibold text-ink">
            {formatDay(selected.date, { year: true })}
          </h2>
          <span className="money text-sm font-semibold text-ink">{money(selected.balanceMinor)}</span>
        </div>
        {selected.balanceMinor < 0 ? <StatusPill state="shortfall" className="self-start">Below zero</StatusPill> : belowBuffer ? <StatusPill state="caution" className="self-start">Below your buffer</StatusPill> : null}
        {dayItems.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {dayItems.map((item) => (
              <li key={item.key} className="flex justify-between gap-3">
                <span className={item.counted ? "text-ink" : "text-ink-2"}>
                  {item.name}
                  {item.counted ? "" : " (not counted)"}
                </span>
                <span className="money shrink-0 text-ink">{formatSignedMoney(item.amountMinor, view.currency)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-2">Nothing scheduled this day.</p>
        )}
      </section>
    </div>
  );
}
