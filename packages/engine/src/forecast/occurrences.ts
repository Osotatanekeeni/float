import { addDays, compareDates, type CalendarDate } from "../dates";
import type { Money } from "../money";
import { occurrenceDates, type Schedule } from "../schedule";
import type { Certainty, OccurrenceRecord } from "./types";

/** How far back an unmarked occurrence can still be overdue (ADR 0007). */
export const OVERDUE_LOOKBACK_DAYS = 30;

type RuleType = OccurrenceRecord["ruleType"];

const ALLOWED: Record<RuleType, readonly OccurrenceRecord["status"][]> = {
  income: ["expected", "received", "late", "missed"],
  expense: ["expected", "paid", "skipped", "late"],
};
const CLOSED = new Set<OccurrenceRecord["status"]>(["received", "missed", "paid", "skipped"]);

/** One open occurrence of a rule, placed on the date it now counts on. */
export interface OpenOccurrence {
  readonly scheduledDate: CalendarDate;
  readonly date: CalendarDate;
  readonly status?: "late" | "overdue";
  readonly amount: Money; // the rule's currency, unsigned
  readonly certainty?: Certainty;
}

interface RuleLike {
  readonly id: string;
  readonly amount: Money;
  readonly schedule: Schedule;
  readonly trackedFrom?: CalendarDate;
  readonly certainty?: Certainty;
}

const keyOf = (ruleType: RuleType, ruleId: string, date: CalendarDate) => `${ruleType}:${ruleId}:${date}`;

function invalid(reason: string): never {
  throw new Error(`Invalid occurrence record: ${reason}`);
}

function validate(record: OccurrenceRecord, rule: RuleLike): void {
  if (!ALLOWED[record.ruleType].includes(record.status)) invalid(`${record.ruleType} cannot be ${record.status}`);
  if ((record.status === "late") !== (record.rescheduledTo !== undefined)) invalid("a new date goes with late, and only late");
  if (record.overrideAmount && record.overrideAmount.currency !== rule.amount.currency) invalid("amount override in another currency");
  if (record.overrideCertainty && record.ruleType !== "income") invalid("only income has certainty");
}

/** Records keyed by occurrence; rejects duplicates. */
export function indexRecords(records: readonly OccurrenceRecord[]): Map<string, OccurrenceRecord> {
  const index = new Map<string, OccurrenceRecord>();
  for (const record of records) {
    const key = keyOf(record.ruleType, record.ruleId, record.scheduledDate);
    if (index.has(key)) invalid("two records for the same occurrence");
    index.set(key, record);
  }
  return index;
}

/**
 * The occurrences of one rule that still count, from the overdue look-back to `end`. Closed ones
 * (received, paid, missed, skipped) are gone: a settled one is already in the balance. Late ones
 * move to their new date; anything still open before today sits on today as overdue, and overdue
 * income drops to uncertain (FLT-INC-06).
 */
export function openOccurrences(
  ruleType: RuleType,
  rule: RuleLike,
  records: ReadonlyMap<string, OccurrenceRecord>,
  today: CalendarDate,
  end: CalendarDate,
): OpenOccurrence[] {
  const floor = addDays(today, -OVERDUE_LOOKBACK_DAYS);
  const from = rule.trackedFrom === undefined ? today : [floor, rule.trackedFrom, today].sort(compareDates)[1];
  const isOccurrence = (date: CalendarDate) => occurrenceDates(rule.schedule, date, date).length === 1;

  const scheduled = new Set(occurrenceDates(rule.schedule, from, end));
  for (const record of records.values()) {
    if (record.ruleType === ruleType && record.ruleId === rule.id && record.status === "late" && isOccurrence(record.scheduledDate)) {
      scheduled.add(record.scheduledDate);
    }
  }

  const open: OpenOccurrence[] = [];
  for (const scheduledDate of scheduled) {
    const record = records.get(keyOf(ruleType, rule.id, scheduledDate));
    if (record) validate(record, rule);
    if (record && CLOSED.has(record.status)) continue;

    let date = record?.rescheduledTo ?? scheduledDate;
    let status: OpenOccurrence["status"] = record?.status === "late" ? "late" : undefined;
    let certainty = ruleType === "income" ? (record?.overrideCertainty ?? rule.certainty) : undefined;
    if (compareDates(date, end) > 0) continue;
    if (compareDates(date, today) < 0) {
      date = today;
      status = "overdue";
      if (ruleType === "income") certainty = "uncertain";
    }
    open.push({ scheduledDate, date, status, amount: record?.overrideAmount ?? rule.amount, certainty });
  }
  return open;
}
