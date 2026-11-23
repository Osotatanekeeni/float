import { CircleAlert, TriangleAlert } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import type { BreakdownView, ExcludedReason } from "@/lib/breakdown/breakdown-view";
import { formatDay } from "@/lib/format-date";
import { formatMoney, formatSignedMoney } from "@/lib/format-money";
import { cn } from "@/lib/utils";

const reasonText: Record<ExcludedReason, string> = {
  estimated: "Estimated income is never counted in Safe-to-Spend.",
  uncertain: "Uncertain income is never counted in Safe-to-Spend.",
  overdue: "Overdue and not yet received, so it is treated as uncertain.",
  "account-excluded": "Paid into an account you left out of forecasts.",
};

function Step({ label, value, emphasis, highlight }: { label: string; value: string; emphasis?: boolean; highlight?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 px-3 py-2",
        emphasis && "border-t border-line-strong pt-3",
        highlight && "rounded-input bg-status-caution text-status-caution-ink",
      )}
    >
      <dt className={cn("text-sm", emphasis ? "font-semibold text-ink" : highlight ? "font-medium" : "text-ink-2")}>{label}</dt>
      <dd className={cn("money shrink-0 font-semibold", emphasis ? "text-lg text-ink" : highlight ? "" : "text-ink")}>{value}</dd>
    </div>
  );
}

/**
 * How Safe-to-Spend is worked out (FLT-FCT-08). Figures are the engine's, rounded as one chain so every
 * displayed line adds up to the headline; the lowest day is highlighted.
 */
export function Breakdown({ view }: { view: BreakdownView }) {
  const money = (minor: number) => formatMoney(minor, view.currency);
  const signed = (minor: number) => formatSignedMoney(minor, view.currency);
  const d = view.display;
  const lowestDay = formatDay(view.steps.lowestDate);

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="adds-up" className="rounded-card border border-line bg-surface p-4 md:p-5">
        <h2 id="adds-up" className="mb-2 text-section font-semibold text-ink">
          How it adds up
        </h2>
        <dl className="flex flex-col">
          <Step label="Total in your accounts" value={money(d.totalMinor)} />
          <Step label="Reserved for commitments" value={signed(-d.reservedMinor)} />
          <Step label="Available today" value={money(d.availableMinor)} emphasis />
          <Step label={`Bills and confirmed income to ${lowestDay}`} value={signed(d.itemsMinor.reduce((a, b) => a + b, 0))} />
          <Step label={`Lowest point, ${lowestDay}`} value={money(d.lowestMinor)} highlight />
          <Step label="Your buffer" value={signed(-d.bufferMinor)} />
          <Step label="Safe to spend" value={money(d.safeToSpendMinor)} emphasis />
        </dl>
        {d.shortfallMinor ? (
          <p className="mt-3 flex items-start gap-2 rounded-input bg-status-shortfall px-3 py-2 text-sm font-medium text-status-shortfall-ink">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {money(d.shortfallMinor)} short of your buffer on {lowestDay}, so Safe-to-Spend is {money(0)}.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="to-lowest" className="flex flex-col gap-2">
        <h2 id="to-lowest" className="text-section font-semibold text-ink">
          What gets you to {lowestDay}
        </h2>
        {view.items.length === 0 ? (
          <p className="text-sm text-ink-2">Nothing counted before the lowest point: it is today.</p>
        ) : (
          <ul aria-label="Items to the lowest day" className="flex flex-col gap-2">
            {view.items.map((item, i) => (
              <li key={`${item.date}-${item.name}-${i}`} className="flex items-start justify-between gap-3 rounded-input border border-line bg-surface px-3 py-2.5">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-medium text-ink">{item.name}</span>
                  <span className="text-xs text-ink-2">{formatDay(item.date)}</span>
                  {item.fromReservationMinor > 0 ? (
                    <StatusPill state="available" className="self-start">
                      {item.fromReservationMinor < -item.amountMinor
                        ? `${money(item.fromReservationMinor)} of ${money(-item.amountMinor)} paid from reserved money`
                        : `Paid from reserved money: ${money(item.fromReservationMinor)}`}
                    </StatusPill>
                  ) : null}
                </div>
                <span className="money shrink-0 font-semibold text-ink">{signed(d.itemsMinor[i])}</span>
              </li>
            ))}
          </ul>
        )}
        {view.laterItems > 0 ? (
          <p className="text-sm text-ink-2">
            {view.laterItems} more {view.laterItems === 1 ? "item" : "items"} after {lowestDay} can&apos;t lower the lowest point.
          </p>
        ) : null}
      </section>

      {view.excluded.length + view.leftOutAccounts.length > 0 ? (
        <section aria-labelledby="not-counted" className="flex flex-col gap-2">
          <h2 id="not-counted" className="text-section font-semibold text-ink">
            Not counted
          </h2>
          <ul aria-label="Not counted" className="flex flex-col gap-2">
            {view.excluded.map((e, i) => (
              <li key={`${e.date}-${e.name}-${i}`} className="flex flex-col gap-1 rounded-input border border-dashed border-line-strong px-3 py-2.5">
                <span className="flex items-start justify-between gap-3">
                  <span className="font-medium text-ink-2">{e.name}</span>
                  <span className="money shrink-0 text-ink-2">{signed(e.amountMinor)}</span>
                </span>
                <span className="text-xs text-ink-2">
                  {formatDay(e.date)}. {reasonText[e.reason]}
                </span>
              </li>
            ))}
            {view.leftOutAccounts.map((a) => (
              <li key={a.name} className="flex flex-col gap-1 rounded-input border border-dashed border-line-strong px-3 py-2.5">
                <span className="font-medium text-ink-2">{a.name}</span>
                <span className="text-xs text-ink-2">
                  {a.reason === "no-rate" ? `No ${a.currency} rate yet, so this account isn't counted.` : "You left this account out of forecasts."}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="assumptions" className="flex flex-col gap-2 text-sm text-ink-2">
        <h2 id="assumptions" className="text-section font-semibold text-ink">
          Rates and assumptions
        </h2>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {view.rates.map((r) => (
            <li key={r.from}>
              <span className="font-mono text-ink">
                1 {r.from} = {r.rate} {r.to}
              </span>
              , from {formatDay(r.effectiveDate)}
              {r.sourceNote ? `, ${r.sourceNote}` : ""}.
              {r.stale ? (
                <span className="ml-1 inline-flex items-center gap-1 text-status-caution-ink">
                  <TriangleAlert aria-hidden className="size-3.5" />
                  Older than a week; update it if it has changed.
                </span>
              ) : null}
            </li>
          ))}
          <li>Covers the next 90 days, to {formatDay(view.assumptions.horizonEnd, { year: true })}, in your timezone ({view.assumptions.timezone}).</li>
          <li>Counts confirmed income only, whatever the timeline shows.</li>
          <li>Unpaid bills past their date are counted today; income that is overdue is not.</li>
          <li>Amounts are shown in whole units; each line is rounded so the lines add up.</li>
        </ul>
      </section>

      <p className="text-xs text-ink-2">An estimate based on your data, not financial advice.</p>
    </div>
  );
}
