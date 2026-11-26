import type { ScenarioChange } from "@float/engine";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import type { Snapshot } from "@/lib/snapshot/types";

const modeLabel = { cautious: "Cautious", expected: "Expected", optimistic: "Optimistic" } as const;

/** One scenario change in plain words, for the list of changes. */
export function describeChange(change: ScenarioChange, snapshot: Snapshot): string {
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? "a deleted item";
  const money = (m: { amountMinor: number; currency: string }) => formatMoney(m.amountMinor, m.currency);
  switch (change.type) {
    case "add-expense":
      return change.date < String(snapshot.today)
        ? `Spend ${money(change.amount)} on ${change.name}, today (was ${formatDay(change.date)})`
        : `Spend ${money(change.amount)} on ${change.name}, ${formatDay(change.date)}`;
    case "add-income":
      return `Extra income: ${money(change.amount)} from ${change.name}${change.schedule.kind === "monthly" ? ", every month" : ""}`;
    case "delay-income":
      return `${name(snapshot.incomes, change.incomeId)} arrives ${formatDay(change.newDate)} instead of ${formatDay(change.scheduledDate)}`;
    case "remove-income":
      return change.scheduledDate
        ? `${name(snapshot.incomes, change.incomeId)} on ${formatDay(change.scheduledDate)} doesn't arrive`
        : `Stop counting ${name(snapshot.incomes, change.incomeId)}`;
    case "skip-expense":
      return `Skip ${name(snapshot.expenses, change.expenseId)} on ${formatDay(change.scheduledDate)}`;
    case "remove-expense":
      return `Cancel ${name(snapshot.expenses, change.expenseId)}`;
    case "change-amount":
      return `${name(change.ruleType === "income" ? snapshot.incomes : snapshot.expenses, change.ruleId)} becomes ${money(change.amount)}`;
    case "change-reservation":
      return `Hold ${money(change.amount)} for ${name(snapshot.commitments, change.commitmentId)} in ${name(snapshot.accounts, change.accountId)}`;
    case "change-buffer":
      return `Buffer becomes ${money(change.amount)}`;
    case "change-mode":
      return `Chart in ${modeLabel[change.mode]} mode`;
  }
}
