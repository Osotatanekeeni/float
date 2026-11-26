import { ChevronRight, CircleAlert, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { Insight } from "@/lib/insights/insights";
import { cn } from "@/lib/utils";

const tone = {
  shortfall: { icon: CircleAlert, classes: "bg-status-shortfall text-status-shortfall-ink" },
  caution: { icon: TriangleAlert, classes: "bg-status-caution text-status-caution-ink" },
  info: { icon: Info, classes: "bg-status-info text-status-info-ink" },
} as const;

/** Insight cards (DESIGN.md 7.4): an understated icon, one clear sentence, a way to see the details. */
export function InsightList({ items }: { items: Insight[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="insights-title" className="flex flex-col gap-2">
      <h2 id="insights-title" className="text-section font-semibold text-ink">
        Worth knowing
      </h2>
      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const { icon: Icon, classes } = tone[item.tone];
          return (
            <li key={item.id}>
              <Link href={item.href} className={cn("flex min-h-11 items-start gap-3 rounded-card px-4 py-3 text-sm", classes)}>
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span className="flex-1">{item.text}</span>
                <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
