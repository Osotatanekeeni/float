import { describe, expect, it } from "vitest";
import { describeSchedule, nextDate } from "./describe-schedule";

describe("describeSchedule()", () => {
  it("says each schedule in plain words", () => {
    expect(describeSchedule({ kind: "once", date: "2026-11-25" })).toBe("Once, on 25 Nov 2026");
    expect(describeSchedule({ kind: "daily", start: "2026-11-06" })).toBe("Every day");
    expect(describeSchedule({ kind: "weekly", start: "2026-11-06" })).toBe("Every Friday");
    expect(describeSchedule({ kind: "biweekly", start: "2026-11-06" })).toBe("Every other Friday");
    expect(describeSchedule({ kind: "monthly", start: "2026-11-01", day: 1 })).toBe("Monthly on the 1st");
    expect(describeSchedule({ kind: "monthly", start: "2026-11-01", day: 22 })).toBe("Monthly on the 22nd");
    expect(describeSchedule({ kind: "monthly", start: "2026-11-01", day: 23 })).toBe("Monthly on the 23rd");
    expect(describeSchedule({ kind: "monthly", start: "2026-11-01", day: 11 })).toBe("Monthly on the 11th");
    expect(describeSchedule({ kind: "monthly", start: "2026-11-01", day: 31 })).toBe("Monthly on the 31st, or the last day of shorter months");
    expect(describeSchedule({ kind: "monthly", start: "2026-11-01", day: "last-working-day" })).toBe("Monthly on the last working day");
    expect(describeSchedule({ kind: "custom", dates: ["2026-11-10", "2026-12-01", "2027-01-05"] })).toBe("On 3 dates");
    expect(describeSchedule({ kind: "custom", dates: ["2026-11-10"] })).toBe("On 1 date");
  });

  it("adds the end date when there is one", () => {
    expect(describeSchedule({ kind: "monthly", start: "2026-11-01", day: 5, end: "2027-04-30" })).toBe("Monthly on the 5th, until 30 Apr 2027");
  });
});

describe("nextDate()", () => {
  it("is the first due date on or after today, or none", () => {
    expect(nextDate({ kind: "monthly", start: "2026-01-01", day: 25 }, "2026-11-24")).toBe("2026-11-25");
    expect(nextDate({ kind: "once", date: "2026-11-01" }, "2026-11-24")).toBeUndefined();
    expect(nextDate({ kind: "custom", dates: ["2026-11-10", "2027-03-01"] }, "2026-11-24")).toBe("2027-03-01");
  });
});
