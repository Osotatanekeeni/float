import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { rrulestr } from "rrule";
import { addDays, calendarDate, compareDates, daysInMonth, type CalendarDate } from "../dates";
import { occurrenceDates, scheduleFromRRule, scheduleToRRule, type Schedule } from "./index";

const d = calendarDate;

function weekday(date: CalendarDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

describe("occurrenceDates() — FLT-INC-02 schedule types", () => {
  it("one-time: the single date, only when inside the window", () => {
    const s: Schedule = { kind: "once", date: d("2026-11-10") };
    expect(occurrenceDates(s, d("2026-11-05"), d("2027-02-03"))).toEqual(["2026-11-10"]);
    expect(occurrenceDates(s, d("2026-11-11"), d("2027-02-03"))).toEqual([]);
    expect(occurrenceDates(s, d("2026-11-01"), d("2026-11-09"))).toEqual([]);
  });

  it("daily: every day from the start, bounded by the window and the end date", () => {
    const s: Schedule = { kind: "daily", start: d("2026-11-03"), end: d("2026-11-08") };
    expect(occurrenceDates(s, d("2026-11-05"), d("2026-11-30"))).toEqual([
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
      "2026-11-08",
    ]);
  });

  it("weekly: same weekday as the start", () => {
    const s: Schedule = { kind: "weekly", start: d("2026-11-06") }; // Friday
    expect(occurrenceDates(s, d("2026-11-05"), d("2026-11-30"))).toEqual([
      "2026-11-06",
      "2026-11-13",
      "2026-11-20",
      "2026-11-27",
    ]);
  });

  it("biweekly: every second week from the start, even when the window starts later", () => {
    const s: Schedule = { kind: "biweekly", start: d("2026-10-02") }; // Friday
    expect(occurrenceDates(s, d("2026-11-05"), d("2026-12-31"))).toEqual([
      "2026-11-13",
      "2026-11-27",
      "2026-12-11",
      "2026-12-25",
    ]);
  });

  it("monthly on a day: the first occurrence is the next matching day on or after the start", () => {
    const s: Schedule = { kind: "monthly", start: d("2026-11-20"), day: 15 };
    expect(occurrenceDates(s, d("2026-11-01"), d("2027-02-28"))).toEqual(["2026-12-15", "2027-01-15", "2027-02-15"]);
  });

  it("monthly on the 31st falls on the last day of shorter months", () => {
    const s: Schedule = { kind: "monthly", start: d("2026-01-01"), day: 31 };
    expect(occurrenceDates(s, d("2026-01-01"), d("2026-06-30"))).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
      "2026-06-30",
    ]);
  });

  it("monthly on the 30th and 29th clamps in February, including leap years", () => {
    const on30: Schedule = { kind: "monthly", start: d("2028-01-01"), day: 30 };
    expect(occurrenceDates(on30, d("2028-01-01"), d("2028-03-31"))).toEqual(["2028-01-30", "2028-02-29", "2028-03-30"]);
    const on29: Schedule = { kind: "monthly", start: d("2027-01-01"), day: 29 };
    expect(occurrenceDates(on29, d("2027-01-01"), d("2027-03-31"))).toEqual(["2027-01-29", "2027-02-28", "2027-03-29"]);
  });

  it("monthly on the last working day skips weekends (Jan 31 2027 is a Sunday)", () => {
    const s: Schedule = { kind: "monthly", start: d("2026-11-01"), day: "last-working-day" };
    expect(occurrenceDates(s, d("2026-11-01"), d("2027-02-28"))).toEqual([
      "2026-11-30",
      "2026-12-31",
      "2027-01-29",
      "2027-02-26",
    ]);
  });

  it("custom dates: sorted, de-duplicated and windowed", () => {
    const s: Schedule = { kind: "custom", dates: [d("2026-12-20"), d("2026-11-10"), d("2026-12-20"), d("2026-10-01")] };
    expect(occurrenceDates(s, d("2026-11-05"), d("2027-02-03"))).toEqual(["2026-11-10", "2026-12-20"]);
  });

  it("an end date before the start date is rejected", () => {
    expect(() => occurrenceDates({ kind: "weekly", start: d("2026-11-10"), end: d("2026-11-09") }, d("2026-11-01"), d("2026-12-01"))).toThrow(/end/i);
  });

  it("an inverted window is rejected", () => {
    expect(() => occurrenceDates({ kind: "once", date: d("2026-11-10") }, d("2026-12-01"), d("2026-11-01"))).toThrow(/window/i);
  });

  it("a monthly day outside 1 to 31 is rejected", () => {
    for (const day of [0, 32, 1.5]) {
      expect(() => occurrenceDates({ kind: "monthly", start: d("2026-11-01"), day }, d("2026-11-01"), d("2026-12-01"))).toThrow(/day/i);
    }
  });

  it("custom with no dates is rejected", () => {
    expect(() => occurrenceDates({ kind: "custom", dates: [] }, d("2026-11-01"), d("2026-12-01"))).toThrow(/date/i);
  });

  it("does not depend on the host timezone (dates come back exactly as calendar days)", () => {
    const s: Schedule = { kind: "monthly", start: d("2026-11-01"), day: 1 };
    expect(occurrenceDates(s, d("2026-11-01"), d("2027-01-01"))).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"]);
  });
});

describe("expansion cache — FLT-FCT-10", () => {
  it("expanding the same schedule over the same window again reuses the frozen result", () => {
    const s: Schedule = { kind: "weekly", start: d("2020-01-03") };
    const first = occurrenceDates(s, d("2026-11-05"), d("2027-02-03"));
    expect(occurrenceDates(s, d("2026-11-05"), d("2027-02-03"))).toBe(first);
    expect(Object.isFrozen(first)).toBe(true);
    expect(occurrenceDates(s, d("2026-11-06"), d("2027-02-03"))).not.toBe(first);
    expect(occurrenceDates({ ...s }, d("2026-11-05"), d("2027-02-03"))).toEqual(first);
  });
});

describe("RFC 5545 round trip", () => {
  it("writes the stored rrule text", () => {
    expect(scheduleToRRule({ kind: "once", date: d("2026-11-10") })).toBe("DTSTART;VALUE=DATE:20261110");
    expect(scheduleToRRule({ kind: "biweekly", start: d("2026-10-02"), end: d("2027-10-01") })).toBe(
      "DTSTART;VALUE=DATE:20261002\nRRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20271001",
    );
    expect(scheduleToRRule({ kind: "monthly", start: d("2026-11-01"), day: 31 })).toBe(
      "DTSTART;VALUE=DATE:20261101\nRRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1",
    );
    expect(scheduleToRRule({ kind: "monthly", start: d("2026-11-01"), day: "last-working-day" })).toBe(
      "DTSTART;VALUE=DATE:20261101\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
    );
    expect(scheduleToRRule({ kind: "custom", dates: [d("2026-12-20"), d("2026-11-10")] })).toBe(
      "DTSTART;VALUE=DATE:20261110\nRDATE;VALUE=DATE:20261110,20261220",
    );
  });

  it("rejects rrule text outside the supported grammar", () => {
    for (const text of [
      "",
      "RRULE:FREQ=DAILY",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=YEARLY",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=MONTHLY;BYMONTHDAY=5,6",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=WEEKLY;INTERVAL=3",
      "DTSTART;VALUE=DATE:20261310",
      "DTSTART:20261110T090000Z",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=DAILY;UNTIL=2027-01-01",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=DAILY;UNTIL=20261109",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=DAILY;FREQ=DAILY",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=MONTHLY;BYMONTHDAY=31",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=MONTHLY;BYMONTHDAY=5;BYSETPOS=-1",
      "DTSTART;VALUE=DATE:20261110\nRRULE:FREQ=DAILY\nRRULE:FREQ=DAILY",
      "DTSTART;VALUE=DATE:20261110\nEXDATE;VALUE=DATE:20261111",
      "DTSTART;VALUE=DATE:20261110\nRDATE;VALUE=DATE:20261111,20261112",
      "DTSTART;VALUE=DATE:20261110\nRDATE;VALUE=DATE:20261110,20261109",
      "DTSTART;VALUE=DATE:20261110\nRDATE;VALUE=DATE:20261110,20261110",
    ]) {
      expect(() => scheduleFromRRule(text)).toThrow(/schedule|date/i);
    }
  });
});

// --- properties ---------------------------------------------------------------

const anyDate = fc
  .integer({ min: Date.UTC(2000, 0, 1), max: Date.UTC(2090, 11, 31) })
  .map((ms) => d(new Date(ms).toISOString().slice(0, 10)));

const maybeEnd = (start: CalendarDate) =>
  fc.option(fc.integer({ min: 0, max: 800 }).map((n) => addDays(start, n)), { nil: undefined });

const anySchedule: fc.Arbitrary<Schedule> = fc.oneof(
  anyDate.map((date): Schedule => ({ kind: "once", date })),
  anyDate.chain((start) =>
    fc.tuple(fc.constantFrom("daily", "weekly", "biweekly" as const), maybeEnd(start)).map(
      ([kind, end]): Schedule => (end === undefined ? { kind, start } : { kind, start, end }),
    ),
  ),
  anyDate.chain((start) =>
    fc.tuple(fc.oneof(fc.integer({ min: 1, max: 31 }), fc.constant("last-working-day" as const)), maybeEnd(start)).map(
      ([day, end]): Schedule => (end === undefined ? { kind: "monthly", start, day } : { kind: "monthly", start, day, end }),
    ),
  ),
  fc.uniqueArray(anyDate, { minLength: 1, maxLength: 12 }).map((dates): Schedule => ({ kind: "custom", dates })),
);

function normalise(s: Schedule): Schedule {
  return s.kind === "custom" ? { kind: "custom", dates: [...new Set(s.dates)].sort() as CalendarDate[] } : s;
}

describe("schedule properties", () => {
  it("rrule text round-trips to the same schedule", () => {
    fc.assert(fc.property(anySchedule, (s) => {
      expect(scheduleFromRRule(scheduleToRRule(s))).toEqual(normalise(s));
    }));
  });

  it("occurrences are strictly ascending, inside the window and within start and end", () => {
    fc.assert(
      fc.property(anySchedule, anyDate, fc.integer({ min: 0, max: 120 }), (s, from, len) => {
        const to = addDays(from, len);
        const dates = occurrenceDates(s, from, to);
        dates.forEach((date, i) => {
          expect(compareDates(date, from)).toBeGreaterThanOrEqual(0);
          expect(compareDates(date, to)).toBeLessThanOrEqual(0);
          if (i > 0) expect(compareDates(dates[i - 1], date)).toBe(-1);
          if ("start" in s) expect(compareDates(date, s.start)).toBeGreaterThanOrEqual(0);
          if ("end" in s && s.end) expect(compareDates(date, s.end)).toBeLessThanOrEqual(0);
        });
      }),
    );
  });

  it("a later window gives the same dates as expanding from the start and filtering", () => {
    fc.assert(
      fc.property(anySchedule, fc.integer({ min: 0, max: 700 }), fc.integer({ min: 0, max: 120 }), (s, offset, len) => {
        const origin = s.kind === "once" ? s.date : s.kind === "custom" ? [...s.dates].sort()[0] : s.start;
        const from = addDays(origin, offset);
        const to = addDays(from, len);
        const full = occurrenceDates(s, origin, to).filter((date) => compareDates(date, from) >= 0);
        expect(occurrenceDates(s, from, to)).toEqual(full);
      }),
    );
  });

  it("monthly on day N lands on min(N, month length), once per month", () => {
    fc.assert(
      fc.property(anyDate, fc.integer({ min: 1, max: 31 }), (start, day) => {
        const dates = occurrenceDates({ kind: "monthly", start, day }, start, addDays(start, 400));
        expect(dates.length).toBeGreaterThanOrEqual(12);
        for (const date of dates) {
          const [y, m, dd] = date.split("-").map(Number);
          expect(dd).toBe(Math.min(day, daysInMonth(y, m)));
        }
      }),
    );
  });

  it("last working day is a weekday and no later weekday exists in that month", () => {
    fc.assert(
      fc.property(anyDate, (start) => {
        for (const date of occurrenceDates({ kind: "monthly", start, day: "last-working-day" }, start, addDays(start, 200))) {
          expect([1, 2, 3, 4, 5]).toContain(weekday(date));
          const [y, m] = date.split("-").map(Number);
          let next = addDays(date, 1);
          while (Number(next.slice(5, 7)) === m && Number(next.slice(0, 4)) === y) {
            expect([0, 6]).toContain(weekday(next));
            next = addDays(next, 1);
          }
        }
      }),
    );
  });

  it("weekly and biweekly keep the start's weekday and the right spacing", () => {
    fc.assert(
      fc.property(anyDate, fc.constantFrom("weekly", "biweekly" as const), fc.integer({ min: 0, max: 60 }), (start, kind, offset) => {
        const from = addDays(start, offset);
        const dates = occurrenceDates({ kind, start }, from, addDays(from, 90));
        const step = kind === "weekly" ? 7 : 14;
        for (const date of dates) expect(weekday(date)).toBe(weekday(start));
        dates.slice(1).forEach((date, i) => expect(date).toBe(addDays(dates[i], step)));
      }),
    );
  });
});

// rrule.js is the reference implementation (ADR 0006): the engine's own date arithmetic must give
// exactly the dates rrule.js gives for the same stored RFC 5545 text.
function rruleOracle(schedule: Schedule, from: CalendarDate, to: CalendarDate): CalendarDate[] {
  // rrule.js wants DATE-TIMEs; UTC midnight stands for the day. Its RRuleSet doesn't count a bare
  // DTSTART as an instance the way RFC 5545 does, so a one-time schedule also gets it as an RDATE.
  const utc = (value: string) => value.replace(/(\d{8})/g, "$1T000000Z");
  const lines = scheduleToRRule(schedule).split("\n").map((line) => utc(line.replace(";VALUE=DATE", "")));
  if (lines.length === 1) lines.push(lines[0].replace("DTSTART", "RDATE"));
  const at = (date: CalendarDate) => new Date(`${date}T00:00:00Z`);
  return rrulestr(lines.join("\n"), { forceset: true })
    .between(at(from), at(to), true)
    .map((instant) => instant.toISOString().slice(0, 10) as CalendarDate);
}

describe("rrule.js agreement", () => {
  it("matches rrule.js on random schedules and windows", () => {
    fc.assert(
      fc.property(anySchedule, fc.integer({ min: -60, max: 900 }), fc.integer({ min: 0, max: 120 }), (s, offset, len) => {
        const origin = s.kind === "once" ? s.date : s.kind === "custom" ? [...s.dates].sort()[0] : s.start;
        const from = addDays(origin, offset);
        const to = addDays(from, len);
        expect(occurrenceDates(s, from, to)).toEqual(rruleOracle(s, from, to));
      }),
    );
  });
});
