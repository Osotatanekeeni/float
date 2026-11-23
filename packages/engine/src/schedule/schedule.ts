import { RRule, Weekday } from "rrule";
import { addDays, calendarDate, compareDates, daysBetween, type CalendarDate } from "../dates";

/** When a scheduled item falls due (FLT-INC-02). Weekly and biweekly repeat on the start's weekday. */
export type Schedule =
  | { kind: "once"; date: CalendarDate }
  | { kind: "daily" | "weekly" | "biweekly"; start: CalendarDate; end?: CalendarDate }
  | { kind: "monthly"; start: CalendarDate; end?: CalendarDate; day: number | "last-working-day" }
  | { kind: "custom"; dates: CalendarDate[] };

type Repeating = Exclude<Schedule, { kind: "once" } | { kind: "custom" }>;

const WORKING_DAYS = [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR];

// rrule.js runs on UTC instants with no TZID, so UTC midnight stands for the calendar day.
function toInstant(date: CalendarDate): Date {
  return new Date(`${date}T00:00:00Z`);
}

function fromInstant(instant: Date): CalendarDate {
  return instant.toISOString().slice(0, 10) as CalendarDate;
}

function toICal(date: CalendarDate): string {
  return date.replaceAll("-", "");
}

function fromICal(value: string): CalendarDate {
  if (!/^\d{8}$/.test(value)) throw new Error(`Unsupported schedule: expected a DATE value`);
  return calendarDate(`${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`);
}

function uniqueSorted(dates: CalendarDate[]): CalendarDate[] {
  return [...new Set(dates)].sort(compareDates);
}

function validate(schedule: Schedule): void {
  if (schedule.kind === "custom" && schedule.dates.length === 0) {
    throw new Error("Custom schedule needs at least one date");
  }
  if (schedule.kind === "monthly" && typeof schedule.day === "number") {
    if (!Number.isInteger(schedule.day) || schedule.day < 1 || schedule.day > 31) {
      throw new Error(`Invalid monthly day: ${schedule.day}`);
    }
  }
  if ("end" in schedule && schedule.end !== undefined && compareDates(schedule.end, schedule.start) < 0) {
    throw new Error("Schedule end date is before its start date");
  }
}

// Day N in months shorter than N falls on the month's last day: the last of {28..N} that exists.
function monthDays(day: number): { bymonthday: number[]; bysetpos?: number[] } {
  if (day <= 28) return { bymonthday: [day] };
  return { bymonthday: Array.from({ length: day - 27 }, (_, i) => 28 + i), bysetpos: [-1] };
}

function ruleParts(schedule: Repeating): string[] {
  const parts: string[] = [];
  switch (schedule.kind) {
    case "daily":
      parts.push("FREQ=DAILY");
      break;
    case "weekly":
      parts.push("FREQ=WEEKLY");
      break;
    case "biweekly":
      parts.push("FREQ=WEEKLY", "INTERVAL=2");
      break;
    case "monthly":
      parts.push("FREQ=MONTHLY");
      if (schedule.day === "last-working-day") {
        parts.push("BYDAY=MO,TU,WE,TH,FR", "BYSETPOS=-1");
      } else {
        const { bymonthday, bysetpos } = monthDays(schedule.day);
        parts.push(`BYMONTHDAY=${bymonthday.join(",")}`);
        if (bysetpos) parts.push("BYSETPOS=-1");
      }
      break;
  }
  if (schedule.end) parts.push(`UNTIL=${toICal(schedule.end)}`);
  return parts;
}

/** RFC 5545 text stored in the `rrule` column. Dates are DATE values, never times. */
export function scheduleToRRule(schedule: Schedule): string {
  validate(schedule);
  switch (schedule.kind) {
    case "once":
      return `DTSTART;VALUE=DATE:${toICal(schedule.date)}`;
    case "custom": {
      const dates = uniqueSorted(schedule.dates);
      return `DTSTART;VALUE=DATE:${toICal(dates[0])}\nRDATE;VALUE=DATE:${dates.map(toICal).join(",")}`;
    }
    default:
      return `DTSTART;VALUE=DATE:${toICal(schedule.start)}\nRRULE:${ruleParts(schedule).join(";")}`;
  }
}

function unsupported(): never {
  throw new Error("Unsupported schedule: rrule text is outside the supported grammar");
}

function parseRule(start: CalendarDate, rule: string): Schedule {
  const fields = new Map<string, string>();
  for (const part of rule.split(";")) {
    const [key, value, extra] = part.split("=");
    if (!key || value === undefined || extra !== undefined || fields.has(key)) unsupported();
    fields.set(key, value);
  }
  const until = fields.get("UNTIL");
  fields.delete("UNTIL");
  const end = until === undefined ? undefined : fromICal(until);
  const withEnd = <T extends object>(s: T) => (end === undefined ? s : { ...s, end });

  const key = [...fields].map(([k, v]) => `${k}=${v}`).join(";");
  let schedule: Schedule;
  if (key === "FREQ=DAILY") schedule = withEnd({ kind: "daily" as const, start });
  else if (key === "FREQ=WEEKLY") schedule = withEnd({ kind: "weekly" as const, start });
  else if (key === "FREQ=WEEKLY;INTERVAL=2") schedule = withEnd({ kind: "biweekly" as const, start });
  else if (key === "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1") {
    schedule = withEnd({ kind: "monthly" as const, start, day: "last-working-day" as const });
  } else {
    const match = /^FREQ=MONTHLY;BYMONTHDAY=([\d,]+)(;BYSETPOS=-1)?$/.exec(key);
    if (!match) unsupported();
    const days = match[1].split(",").map(Number);
    const day = days[days.length - 1];
    const expected = day <= 28 ? `${day}` : monthDays(day).bymonthday.join(",");
    if (match[1] !== expected || Boolean(match[2]) !== day > 28) unsupported();
    schedule = withEnd({ kind: "monthly" as const, start, day });
  }
  validate(schedule);
  return schedule;
}

/** Parses text written by `scheduleToRRule`. Anything else is rejected rather than guessed at. */
export function scheduleFromRRule(text: string): Schedule {
  const lines = text.split("\n");
  const head = /^DTSTART;VALUE=DATE:(\d{8})$/.exec(lines[0] ?? "");
  if (!head || lines.length > 2) unsupported();
  const start = fromICal(head[1]);
  if (lines.length === 1) return { kind: "once", date: start };

  const rdate = /^RDATE;VALUE=DATE:([\d,]+)$/.exec(lines[1]);
  if (rdate) {
    const dates = rdate[1].split(",").map(fromICal);
    if (dates[0] !== start || uniqueSorted(dates).join() !== dates.join()) unsupported();
    return { kind: "custom", dates };
  }
  const rrule = /^RRULE:(.+)$/.exec(lines[1]);
  if (!rrule) unsupported();
  return parseRule(start, rrule[1]);
}

// rrule.js iterates from DTSTART, so an old rule would walk years to reach the window. Start
// iterating at the window instead, on a boundary that keeps the rule's phase.
function iterationStart(schedule: Repeating, from: CalendarDate): CalendarDate {
  if (compareDates(from, schedule.start) <= 0) return schedule.start;
  switch (schedule.kind) {
    case "daily":
      return from;
    case "weekly":
    case "biweekly": {
      const step = schedule.kind === "weekly" ? 7 : 14;
      return addDays(schedule.start, Math.floor(daysBetween(schedule.start, from) / step) * step);
    }
    case "monthly":
      return `${from.slice(0, 8)}01` as CalendarDate;
  }
}

function toRRule(schedule: Repeating, from: CalendarDate): RRule {
  const freq = schedule.kind === "daily" ? RRule.DAILY : schedule.kind === "monthly" ? RRule.MONTHLY : RRule.WEEKLY;
  const options: ConstructorParameters<typeof RRule>[0] = {
    freq,
    dtstart: toInstant(iterationStart(schedule, from)),
    interval: schedule.kind === "biweekly" ? 2 : 1,
    until: schedule.end ? toInstant(schedule.end) : null,
  };
  if (schedule.kind === "monthly") {
    if (schedule.day === "last-working-day") {
      options.byweekday = WORKING_DAYS as Weekday[];
      options.bysetpos = [-1];
    } else {
      Object.assign(options, monthDays(schedule.day));
    }
  }
  return new RRule(options);
}

/** Due dates of `schedule` from `from` to `to`, both inclusive, ascending and without repeats. */
export function occurrenceDates(schedule: Schedule, from: CalendarDate, to: CalendarDate): CalendarDate[] {
  if (compareDates(from, to) > 0) throw new Error("Invalid window: from is after to");
  validate(schedule);
  const inWindow = (date: CalendarDate) => compareDates(date, from) >= 0 && compareDates(date, to) <= 0;
  switch (schedule.kind) {
    case "once":
      return inWindow(schedule.date) ? [schedule.date] : [];
    case "custom":
      return uniqueSorted(schedule.dates).filter(inWindow);
    default:
      return toRRule(schedule, from).between(toInstant(from), toInstant(to), true).map(fromInstant);
  }
}
