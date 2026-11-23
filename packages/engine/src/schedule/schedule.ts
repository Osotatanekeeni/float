import { addDays, calendarDate, compareDates, daysBetween, daysInMonth, type CalendarDate } from "../dates";

/** When a scheduled item falls due (FLT-INC-02). Weekly and biweekly repeat on the start's weekday. */
export type Schedule =
  | { readonly kind: "once"; readonly date: CalendarDate }
  | { readonly kind: "daily" | "weekly" | "biweekly"; readonly start: CalendarDate; readonly end?: CalendarDate }
  | { readonly kind: "monthly"; readonly start: CalendarDate; readonly end?: CalendarDate; readonly day: number | "last-working-day" }
  | { readonly kind: "custom"; readonly dates: readonly CalendarDate[] };

type Repeating = Exclude<Schedule, { kind: "once" } | { kind: "custom" }>;

function toICal(date: CalendarDate): string {
  return date.replaceAll("-", "");
}

function fromICal(value: string): CalendarDate {
  if (!/^\d{8}$/.test(value)) throw new Error(`Unsupported schedule: expected a DATE value`);
  return calendarDate(`${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`);
}

function uniqueSorted(dates: readonly CalendarDate[]): CalendarDate[] {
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

function dateOf(year: number, month: number, day: number): CalendarDate {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` as CalendarDate;
}

function isWeekend(year: number, month: number, day: number): boolean {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

function dueDayInMonth(year: number, month: number, day: number | "last-working-day"): number {
  const length = daysInMonth(year, month);
  if (day !== "last-working-day") return Math.min(day, length);
  let last = length;
  while (isWeekend(year, month, last)) last--;
  return last;
}

// Plain date arithmetic for the six schedule types. rrule.js is the reference these are tested
// against (ADR 0006); expanding through it was too slow for FLT-FCT-10.
function expandRepeating(schedule: Repeating, from: CalendarDate, to: CalendarDate): CalendarDate[] {
  const first = compareDates(from, schedule.start) > 0 ? from : schedule.start;
  const last = schedule.end && compareDates(schedule.end, to) < 0 ? schedule.end : to;
  const dates: CalendarDate[] = [];
  if (compareDates(first, last) > 0) return dates;

  if (schedule.kind === "monthly") {
    let [year, month] = first.split("-").map(Number);
    for (;;) {
      const date = dateOf(year, month, dueDayInMonth(year, month, schedule.day));
      if (compareDates(date, last) > 0) return dates;
      if (compareDates(date, first) >= 0) dates.push(date);
      [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
    }
  }

  const step = schedule.kind === "daily" ? 1 : schedule.kind === "weekly" ? 7 : 14;
  const skipped = Math.ceil(daysBetween(schedule.start, first) / step) * step;
  for (let date = addDays(schedule.start, skipped); compareDates(date, last) <= 0; date = addDays(date, step)) {
    dates.push(date);
  }
  return dates;
}

// Schedules are immutable, so expansions are memoised per schedule object and window. A forecast
// and Safe-to-Spend share rules, and a scenario keeps every rule it doesn't change (FLT-FCT-10).
const cache = new WeakMap<Schedule, Map<string, readonly CalendarDate[]>>();

function expand(schedule: Schedule, from: CalendarDate, to: CalendarDate): CalendarDate[] {
  const inWindow = (date: CalendarDate) => compareDates(date, from) >= 0 && compareDates(date, to) <= 0;
  switch (schedule.kind) {
    case "once":
      return inWindow(schedule.date) ? [schedule.date] : [];
    case "custom":
      return uniqueSorted(schedule.dates).filter(inWindow);
    default:
      return expandRepeating(schedule, from, to);
  }
}

/** Due dates of `schedule` from `from` to `to`, both inclusive, ascending and without repeats. */
export function occurrenceDates(schedule: Schedule, from: CalendarDate, to: CalendarDate): readonly CalendarDate[] {
  if (compareDates(from, to) > 0) throw new Error("Invalid window: from is after to");
  const key = `${from}/${to}`;
  const hit = cache.get(schedule)?.get(key);
  if (hit) return hit;
  validate(schedule);
  const dates = Object.freeze(expand(schedule, from, to));
  if (!cache.has(schedule)) cache.set(schedule, new Map());
  cache.get(schedule)!.set(key, dates);
  return dates;
}
