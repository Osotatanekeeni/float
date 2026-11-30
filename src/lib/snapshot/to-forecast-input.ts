import {
  addDays,
  calendarDate,
  compareDates,
  fxRate,
  money,
  type CurrencyCode,
  type FxRate,
  type ForecastInput,
  type OccurrenceRecord,
  type Schedule,
} from "@float/engine";
import type { ScheduleJson, Snapshot, SnapshotOccurrence, SnapshotRate } from "./types";

/** PRD edge case "Multiple currencies": rates older than 7 days are flagged. */
export const STALE_RATE_DAYS = 7;

export interface MappedSnapshot {
  input: ForecastInput;
  /** Foreign currencies of included accounts that have no rate; those accounts are left out. */
  missingRates: string[];
  staleRates: SnapshotRate[];
}

/** Checks every date, so a malformed payload fails here rather than deep in the engine. */
export function toSchedule(json: ScheduleJson): Schedule {
  switch (json.kind) {
    case "once":
      return { kind: "once", date: calendarDate(json.date) };
    case "custom":
      return { kind: "custom", dates: json.dates.map(calendarDate) };
    case "monthly":
      return { kind: "monthly", start: calendarDate(json.start), day: json.day, ...(json.end && { end: calendarDate(json.end) }) };
    default:
      return { kind: json.kind, start: calendarDate(json.start), ...(json.end && { end: calendarDate(json.end) }) };
  }
}

function toRecord(o: SnapshotOccurrence, currency: string): OccurrenceRecord {
  const base = { ruleType: o.ruleType, ruleId: o.ruleId, scheduledDate: calendarDate(o.scheduledDate) };
  // "overdue" is worked out by the engine; a late record without a new date has nothing to move.
  const status = o.status === "overdue" || (o.status === "late" && !o.actualDate) ? "expected" : o.status;
  return {
    ...base,
    status,
    ...(status === "late" && { rescheduledTo: calendarDate(o.actualDate!) }),
    ...(o.overrideAmountMinor !== null && { overrideAmount: money(o.overrideAmountMinor, currency) }),
    ...(o.overrideCertainty !== null && o.ruleType === "income" && { overrideCertainty: o.overrideCertainty }),
  };
}

/** The engine's input from a snapshot. Pure, so the browser and the server map it the same way. */
export function toForecastInput(snapshot: Snapshot): MappedSnapshot {
  const today = calendarDate(snapshot.today);
  const base = snapshot.settings.baseCurrency;
  const rates: FxRate[] = [];
  const staleRates: SnapshotRate[] = [];
  for (const r of snapshot.rates) {
    if (r.to !== base) continue;
    const effectiveDate = calendarDate(r.effectiveDate);
    rates.push(fxRate({ from: r.from, to: r.to, rate: r.rate, effectiveDate, ...(r.sourceNote && { sourceNote: r.sourceNote }) }));
    if (compareDates(effectiveDate, addDays(today, -STALE_RATE_DAYS)) < 0) staleRates.push(r);
  }

  const hasRate = (currency: string) => currency === base || rates.some((r) => r.from === currency);
  const missingRates = [...new Set(snapshot.accounts.filter((a) => a.includeInForecast && !hasRate(a.currency)).map((a) => a.currency))].sort();
  const currencyOf = new Map(snapshot.accounts.map((a) => [a.id, a.currency]));
  const ruleCurrency = new Map<string, string>();
  for (const rule of snapshot.incomes) ruleCurrency.set(`income:${rule.id}`, currencyOf.get(rule.accountId)!);
  for (const rule of snapshot.expenses) ruleCurrency.set(`expense:${rule.id}`, currencyOf.get(rule.accountId)!);

  const input: ForecastInput = {
    today,
    baseCurrency: money(0, base).currency as CurrencyCode,
    buffer: money(snapshot.settings.bufferMinor, base),
    rates,
    accounts: snapshot.accounts.map((a) => ({
      id: a.id,
      balance: money(a.balanceMinor, a.currency),
      includeInForecast: a.includeInForecast && hasRate(a.currency),
    })),
    incomes: snapshot.incomes.map((r) => ({
      id: r.id,
      name: r.name,
      accountId: r.accountId,
      amount: money(r.amountMinor, currencyOf.get(r.accountId)!),
      schedule: toSchedule(r.schedule),
      certainty: r.certainty,
      trackedFrom: calendarDate(r.trackedFrom),
    })),
    expenses: snapshot.expenses.map((r) => ({
      id: r.id,
      name: r.name,
      accountId: r.accountId,
      amount: money(r.amountMinor, currencyOf.get(r.accountId)!),
      schedule: toSchedule(r.schedule),
      paused: r.paused,
      trackedFrom: calendarDate(r.trackedFrom),
    })),
    commitments: snapshot.commitments.map((c) => ({ id: c.id, ...(c.linkedExpenseRuleId && { linkedExpenseRuleId: c.linkedExpenseRuleId }) })),
    reservations: snapshot.reservations.map((r) => ({ commitmentId: r.commitmentId, accountId: r.accountId, amount: money(r.amountMinor, currencyOf.get(r.accountId)!) })),
    occurrences: snapshot.occurrences.flatMap((o) => {
      const currency = ruleCurrency.get(`${o.ruleType}:${o.ruleId}`);
      return currency ? [toRecord(o, currency)] : [];
    }),
  };
  return { input, missingRates, staleRates };
}
