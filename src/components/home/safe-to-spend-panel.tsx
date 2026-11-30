import { ChevronRight, CircleAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import type { HomeSummary } from "@/lib/home/home-summary";

/**
 * Float's signature component (DESIGN.md 7.1): sage in light mode, deep teal in dark, one clear amount,
 * a small explanation. The total leads; the per-day figure is secondary (D2). No animated counters.
 */
export function SafeToSpendPanel({ summary }: { summary: HomeSummary }) {
  const money = (minor: number) => formatMoney(minor, summary.currency);
  return (
    <section aria-labelledby="sts-heading" className="flex flex-col gap-4 rounded-card bg-brand-soft p-5 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 id="sts-heading" className="text-sm font-medium text-ink-2">
          Safe to spend
        </h2>
        <p className="money text-hero font-semibold text-ink md:text-[2.5rem]">{money(summary.safeToSpendMinor)}</p>
        {summary.perDay ? (
          <p className="text-[0.9375rem] text-ink">
            About {money(summary.perDay.amountMinor)} a day for the {summary.perDay.days} {summary.perDay.days === 1 ? "day" : "days"} until{" "}
            {formatDay(summary.perDay.until)}
          </p>
        ) : (
          <p className="text-[0.9375rem] text-ink-2">No confirmed income in the next 90 days, so there is no daily figure.</p>
        )}
      </div>

      {summary.shortfallMinor ? (
        <p className="flex items-start gap-2 rounded-input bg-status-shortfall px-3 py-2 text-sm font-medium text-status-shortfall-ink">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {money(summary.shortfallMinor)} short of your buffer on {formatDay(summary.lowest.date)}
        </p>
      ) : (
        <p className="text-sm text-ink-2">
          Lowest point {money(summary.lowest.balanceMinor)} on {formatDay(summary.lowest.date)}, keeping your {money(summary.bufferMinor)} buffer.
        </p>
      )}

      <p className="text-sm text-ink-2">Based on your current balance, reserved commitments and confirmed income.</p>

      <ul aria-label="Your money" className="grid grid-cols-3 gap-2 border-t border-line-strong/60 pt-3">
        {[
          ["Total", summary.totalMinor],
          ["Reserved", summary.reservedMinor],
          ["Available", summary.availableMinor],
        ].map(([label, minor]) => (
          <li key={label} className="flex min-w-0 flex-col">
            <span className="text-xs text-ink-2">{label}</span>
            <span className="money truncate text-[0.9375rem] font-semibold text-ink">{money(minor as number)}</span>
          </li>
        ))}
      </ul>

      {[...summary.missingRates.map((m) => `Add a ${m.currency} rate to count ${m.accounts.join(" and ")}.`), ...summary.staleRates.map((s) => `Your ${s.currency} rate is from ${formatDay(s.effectiveDate)}. Update it if it has changed.`)].map((text) => (
        <p key={text} className="flex items-start gap-2 rounded-input bg-status-caution px-3 py-2 text-sm text-status-caution-ink">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {text}
        </p>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-2">An estimate based on your data, not financial advice.</p>
        <Link href="/safe-to-spend" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand underline-offset-4 hover:underline">
          See how this is worked out
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
    </section>
  );
}
