import { describe, expect, it } from "vitest";
import { formatDay, formatLongDay } from "./format-date";

describe("date formatting (calendar dates never shift with the host timezone)", () => {
  it("formats a short day and a long day", () => {
    expect(formatDay("2026-11-22")).toBe("22 Nov");
    expect(formatLongDay("2026-11-05")).toBe("Thursday 5 November");
  });

  it("adds the year only when asked", () => {
    expect(formatDay("2027-01-03", { year: true })).toBe("3 Jan 2027");
  });
});
