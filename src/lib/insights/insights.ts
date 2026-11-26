import { addDays, calendarDate, forecast, type TimelineEntry } from "@float/engine";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import type { Snapshot } from "@/lib/snapshot/types";

export interface Insight {
  id: "negative-before-income" | "clustered-bills" | "reserved-money" | "next-income-unsure";
  tone: "shortfall" | "caution" | "info";
  text: string;
  href: string;
}

/** Rule-based insights, each with its numbers (FLT-INS-01). Ordered most urgent first. No AI. */
export function insights(snapshot: Snapshot): Insight[] {
  const { input } = toForecastInput(snapshot);
  if (snapshot.accounts.length === 0) return [];
  const currency = input.baseCurrency;
  const money = (m: number) => formatMoney(m, currency);
  const cautious = forecast(input, "cautious");
  const all = forecast(input, "optimistic");
  const out: Insight[] = [];

  // 1. Negative before the next confirmed income.
  const nextConfirmed = cautious.entries.find((e) => e.ruleType === "income" && !e.excluded && e.date > input.today);
  const until = nextConfirmed?.date ?? cautious.days.at(-1)!.date;
  const firstNegative = cautious.days.find((d) => d.date <= until && d.balance.amountMinor < 0);
  if (firstNegative) {
    const lowest = cautious.days.filter((d) => d.date <= until).reduce((a, b) => (b.balance.amountMinor < a.balance.amountMinor ? b : a));
    out.push({
      id: "negative-before-income",
      tone: "shortfall",
      text: nextConfirmed
        ? `You'd go below zero on ${formatDay(firstNegative.date)}, before ${nextConfirmed.name} arrives on ${formatDay(nextConfirmed.date)}. At its lowest you'd be ${money(-lowest.balance.amountMinor)} short.`
        : `You'd go below zero on ${formatDay(firstNegative.date)}, and no confirmed income is due in the next 90 days.`,
      href: "/timeline",
    });
  }

  // 2. Large bills clustered within one week.
  const bills = cautious.entries.filter((e): e is TimelineEntry => e.ruleType === "expense" && !e.excluded && e.effect.amountMinor < 0);
  const available = Math.max(cautious.available.amountMinor, 1);
  let cluster: { from: string; to: string; total: number; count: number } | undefined;
  for (const bill of bills) {
    const end = addDays(calendarDate(bill.date), 6);
    const week = bills.filter((b) => b.date >= bill.date && b.date <= end);
    const total = week.reduce((s, b) => s - b.effect.amountMinor, 0);
    if (week.length >= 3 && total >= available / 4 && (!cluster || total > cluster.total)) {
      cluster = { from: bill.date, to: week.at(-1)!.date, total, count: week.length };
    }
  }
  if (cluster) {
    out.push({
      id: "clustered-bills",
      tone: "caution",
      text: `${cluster.count} bills totalling ${money(cluster.total)} fall between ${formatDay(cluster.from)} and ${formatDay(cluster.to)}.`,
      href: "/timeline",
    });
  }

  // 3. Next income is estimated, uncertain, late or overdue.
  const nextIncome = all.entries.find((e) => e.ruleType === "income" && e.excluded !== "account-excluded");
  if (nextIncome && (nextIncome.certainty !== "confirmed" || nextIncome.status)) {
    const why =
      nextIncome.status === "overdue"
        ? `is overdue (it was due ${formatDay(nextIncome.scheduledDate)})`
        : nextIncome.status === "late"
          ? `is late, now expected ${formatDay(nextIncome.date)}`
          : `is ${nextIncome.certainty}`;
    out.push({
      id: "next-income-unsure",
      tone: "info",
      text: `Your next income, ${nextIncome.name} (${money(nextIncome.amount.amountMinor)}), ${why}, so Safe-to-Spend doesn't count it.`,
      href: "/income",
    });
  }

  // 4. Available is below total because of reservations.
  if (cautious.reserved.amountMinor > 0) {
    const biggest = [...snapshot.commitments].sort((a, b) => {
      const held = (id: string) => snapshot.reservations.filter((r) => r.commitmentId === id).reduce((s, r) => s + r.amountMinor, 0);
      return held(b.id) - held(a.id);
    })[0];
    out.push({
      id: "reserved-money",
      tone: "info",
      text: `${money(cautious.reserved.amountMinor)} of your ${money(cautious.total.amountMinor)} is reserved${biggest ? `, mostly for ${biggest.name}` : ""}, so ${money(cautious.available.amountMinor)} is available.`,
      href: "/commitments",
    });
  }

  return out;
}
