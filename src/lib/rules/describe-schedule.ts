import { addDays, calendarDate, occurrenceDates } from "@float/engine";
import { formatDay } from "@/lib/format-date";
import type { ScheduleJson } from "@/lib/snapshot/types";
import { toSchedule } from "@/lib/snapshot/to-forecast-input";

function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

const weekday = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** A schedule in plain words, for lists ("Monthly on the 31st, or the last day of shorter months"). */
export function describeSchedule(s: ScheduleJson): string {
  const until = "end" in s && s.end ? `, until ${formatDay(s.end, { year: true })}` : "";
  switch (s.kind) {
    case "once":
      return `Once, on ${formatDay(s.date, { year: true })}`;
    case "custom":
      return `On ${s.dates.length} ${s.dates.length === 1 ? "date" : "dates"}`;
    case "daily":
      return `Every day${until}`;
    case "weekly":
      return `Every ${weekday(s.start)}${until}`;
    case "biweekly":
      return `Every other ${weekday(s.start)}${until}`;
    case "monthly":
      if (s.day === "last-working-day") return `Monthly on the last working day${until}`;
      return `Monthly on the ${ordinal(s.day)}${s.day > 28 ? ", or the last day of shorter months" : ""}${until}`;
  }
}

/** The first due date on or after today, looking a year ahead. */
export function nextDate(s: ScheduleJson, today: string): string | undefined {
  const from = calendarDate(today);
  return occurrenceDates(toSchedule(s), from, addDays(from, 366))[0];
}
