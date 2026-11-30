import { addDays, compareDates, daysBetween, type CalendarDate } from "../dates";
import { add, convert, money, negate, subtract, sum, type FxRate, type Money } from "../money";
import { indexRecords, openOccurrences } from "./occurrences";
import type {
  Certainty,
  DayBalance,
  ExclusionReason,
  Forecast,
  ForecastInput,
  ForecastMode,
  SafeToSpend,
  TimelineEntry,
} from "./types";

export const HORIZON_DAYS = 90; // D6
const MILESTONES = [7, 14, 30, 60, 90] as const;

const COUNTED: Record<ForecastMode, readonly Certainty[]> = {
  cautious: ["confirmed"],
  expected: ["confirmed", "estimated"],
  optimistic: ["confirmed", "estimated", "uncertain"],
};

interface Item {
  date: CalendarDate;
  ruleType: "income" | "expense";
  ruleId: string;
  scheduledDate: CalendarDate;
  status?: "late" | "overdue";
  name: string;
  certainty?: Certainty;
  amount: Money; // signed, base currency
  excluded?: ExclusionReason;
}

function byTimelineOrder(a: Item, b: Item): number {
  return (
    compareDates(a.date, b.date) ||
    (a.ruleType === b.ruleType ? 0 : a.ruleType === "income" ? -1 : 1) ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
    (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0) ||
    compareDates(a.scheduledDate, b.scheduledDate)
  );
}

function minMoney(a: Money, b: Money): Money {
  return a.amountMinor <= b.amountMinor ? a : b;
}

/**
 * Projects available money for 90 days (PRD 2.5): expand rules, filter by mode, convert at the
 * stored rates, let reservations pay their linked expenses, then accumulate P(d).
 */
export function forecast(input: ForecastInput, mode: ForecastMode): Forecast {
  const { today, baseCurrency } = input;
  const end = addDays(today, HORIZON_DAYS);
  const zero = money(0, baseCurrency);

  const ratesUsed = new Map<string, FxRate>();
  const rateFor = (currency: string) => input.rates.find((r) => r.from === currency && r.to === baseCurrency);
  const toBase = (value: Money): Money => {
    if (value.currency === baseCurrency) return value;
    const rate = rateFor(value.currency);
    if (!rate) throw new Error(`No stored rate from ${value.currency} to ${baseCurrency}`);
    ratesUsed.set(rate.from, rate);
    return convert(value, rate).result;
  };

  const accounts = new Map(input.accounts.map((a) => [a.id, a]));
  // An excluded account with no rate can't be shown in the base currency; its items are left off.
  const unconvertible = (account: { includeInForecast: boolean; balance: Money }) =>
    !account.includeInForecast && account.balance.currency !== baseCurrency && !rateFor(account.balance.currency);
  const accountOf = (accountId: string, value: Money) => {
    const account = accounts.get(accountId);
    if (!account) throw new Error(`Unknown account: ${accountId}`);
    if (account.balance.currency !== value.currency) {
      throw new Error(`Currency mismatch: ${value.currency} on a ${account.balance.currency} account`);
    }
    return account;
  };

  const total = sum(input.accounts.filter((a) => a.includeInForecast).map((a) => toBase(a.balance)), baseCurrency);

  const remaining = new Map<string, Money>();
  for (const r of input.reservations) {
    if (!accountOf(r.accountId, r.amount).includeInForecast) continue;
    remaining.set(r.commitmentId, add(remaining.get(r.commitmentId) ?? zero, toBase(r.amount)));
  }
  const reserved = sum([...remaining.values()], baseCurrency);
  const available = subtract(total, reserved);

  const paidFrom = new Map<string, string[]>();
  for (const c of input.commitments) {
    if (c.linkedExpenseRuleId) paidFrom.set(c.linkedExpenseRuleId, [...(paidFrom.get(c.linkedExpenseRuleId) ?? []), c.id]);
  }

  const records = indexRecords(input.occurrences ?? []);
  const items: Item[] = [];
  for (const rule of input.incomes) {
    const account = accountOf(rule.accountId, rule.amount);
    if (unconvertible(account)) continue;
    for (const o of openOccurrences("income", rule, records, today, end)) {
      const certainty = o.certainty!;
      const excluded = !account.includeInForecast ? "account-excluded" : COUNTED[mode].includes(certainty) ? undefined : "mode";
      items.push({ date: o.date, scheduledDate: o.scheduledDate, status: o.status, ruleType: "income", ruleId: rule.id, name: rule.name, certainty, amount: toBase(o.amount), excluded });
    }
  }
  for (const rule of input.expenses) {
    const account = accountOf(rule.accountId, rule.amount);
    if (rule.paused || unconvertible(account)) continue; // FLT-EXP-03
    const excluded = account.includeInForecast ? undefined : "account-excluded";
    for (const o of openOccurrences("expense", rule, records, today, end)) {
      items.push({ date: o.date, scheduledDate: o.scheduledDate, status: o.status, ruleType: "expense", ruleId: rule.id, name: rule.name, amount: negate(toBase(o.amount)), excluded });
    }
  }
  items.sort(byTimelineOrder);

  let running = available;
  const entries: TimelineEntry[] = items.map((item) => {
    let fromReservation = zero;
    let effect = zero;
    if (!item.excluded) {
      effect = item.amount;
      if (item.ruleType === "expense") {
        for (const commitmentId of paidFrom.get(item.ruleId) ?? []) {
          const left = remaining.get(commitmentId) ?? zero;
          const covered = minMoney(left, negate(effect));
          remaining.set(commitmentId, subtract(left, covered));
          fromReservation = add(fromReservation, covered);
          effect = add(effect, covered);
        }
      }
    }
    running = add(running, effect);
    return { ...item, fromReservation, effect, running };
  });

  const days: DayBalance[] = [];
  let next = 0;
  let balance = available;
  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const date = addDays(today, i);
    while (next < entries.length && entries[next].date <= date) balance = entries[next++].running;
    days.push({ date, balance });
  }
  const lowest = days.reduce((low, day) => (day.balance.amountMinor < low.balance.amountMinor ? day : low));
  const milestones = Object.fromEntries(MILESTONES.map((n) => [n, days[n].balance])) as Forecast["milestones"];

  return { mode, today, total, reserved, available, entries, days, lowest, milestones, ratesUsed: [...ratesUsed.values()] };
}

/** Safe-to-Spend (FLT-FCT-07): always Cautious, confirmed income only (D1, invariant 4). */
export function safeToSpend(input: ForecastInput): SafeToSpend {
  if (input.buffer.currency !== input.baseCurrency) {
    throw new Error(`Currency mismatch: buffer in ${input.buffer.currency}, base is ${input.baseCurrency}`);
  }
  const f = forecast(input, "cautious");
  const headroom = subtract(f.lowest.balance, input.buffer);
  const total = headroom.amountMinor > 0 ? headroom : money(0, input.baseCurrency);
  const shortfall = headroom.amountMinor < 0 ? negate(headroom) : undefined;

  const nextIncome = f.entries.find((e) => e.ruleType === "income" && !e.excluded && e.date > input.today);
  const perDay = nextIncome && (() => {
    const days = daysBetween(input.today, nextIncome.date);
    return { amount: money(Math.floor(total.amountMinor / days), input.baseCurrency), days, until: nextIncome.date };
  })();

  return { total, lowest: f.lowest, buffer: input.buffer, ...(shortfall && { shortfall }), ...(perDay && { perDay }) };
}
