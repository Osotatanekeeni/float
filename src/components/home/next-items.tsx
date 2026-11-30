import Link from "next/link";
import { formatDay } from "@/lib/format-date";
import { formatSignedMoney } from "@/lib/format-money";
import type { TimelineView } from "@/lib/timeline/timeline-view";

/** The next five things due (PRD home screen), as counted in Safe-to-Spend. */
export function NextItems({ view }: { view: TimelineView }) {
  const items = view.days.flatMap((d) => d.items.filter((i) => i.counted).map((i) => ({ ...i, date: d.date }))).slice(0, 5);
  return (
    <section aria-labelledby="next-title" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 id="next-title" className="text-section font-semibold text-ink">
          Coming up
        </h2>
        <Link href="/timeline" className="inline-flex min-h-11 items-center text-sm font-medium text-brand">
          See timeline
        </Link>
      </div>
      {items.length ? (
        <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
          {items.map((i) => (
            <li key={i.key} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium text-ink">{i.name}</span>
                <span className="text-xs text-ink-2">
                  {formatDay(i.date)}
                  {i.status === "overdue" ? ", overdue" : i.status === "late" ? ", late" : ""}
                </span>
              </span>
              <span className={i.amountMinor > 0 ? "money shrink-0 font-semibold text-status-income-ink" : "money shrink-0 font-semibold text-ink"}>
                {formatSignedMoney(i.amountMinor, view.currency)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-2">Nothing due in the next 90 days.</p>
      )}
    </section>
  );
}
