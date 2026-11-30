import { describe, expect, it } from "vitest";
import { snapshotFixture } from "@/lib/snapshot/fixtures";
import { timelineView } from "./timeline-view";

const ngn = (major: number) => major * 100;

describe("timelineView() — FLT-FCT-01, 02, 03", () => {
  it("groups the worked example by day with the running balance after each item", () => {
    const view = timelineView(snapshotFixture(), "cautious");
    expect(view.startingAvailableMinor).toBe(ngn(300_000));
    expect(view.days.map((d) => [d.date, d.items.map((i) => i.name), d.endBalanceMinor])).toEqual([
      ["2026-11-07", ["Electricity"], ngn(280_000)],
      ["2026-11-10", ["Freelance payment"], ngn(280_000)],
      ["2026-11-15", ["Subscription"], ngn(272_000)],
      ["2026-11-19", ["Rent"], ngn(272_000)],
      ["2026-11-20", ["Internet"], ngn(247_000)],
      ["2026-11-22", ["Loan repayment"], ngn(217_000)],
      ["2026-11-25", ["Salary"], ngn(617_000)],
    ]);
  });

  it("ends on P(90) from the engine", () => {
    const view = timelineView(snapshotFixture(), "cautious");
    expect(view.end).toEqual({ date: "2027-02-03", balanceMinor: ngn(617_000) });
    expect(view.days.at(-1)!.endBalanceMinor).toBe(view.end.balanceMinor);
  });

  it("marks income that the mode leaves out, and counts it once the mode allows (FLT-FCT-02)", () => {
    const freelance = (mode: "cautious" | "expected") => timelineView(snapshotFixture(), mode).days.find((d) => d.date === "2026-11-10")!.items[0];
    expect(freelance("cautious")).toMatchObject({ counted: false, certainty: "estimated", amountMinor: ngn(150_000), effectMinor: 0 });
    expect(freelance("expected")).toMatchObject({ counted: true, effectMinor: ngn(150_000) });
    expect(timelineView(snapshotFixture(), "expected").days.find((d) => d.date === "2026-11-10")!.endBalanceMinor).toBe(ngn(430_000));
  });

  it("says when an expense is paid from a reservation", () => {
    const rent = timelineView(snapshotFixture(), "cautious").days.find((d) => d.date === "2026-11-19")!.items[0];
    expect(rent).toMatchObject({ amountMinor: ngn(-200_000), fromReservationMinor: ngn(200_000), effectMinor: 0, counted: true });
  });

  it("flags days below the buffer and below zero (FLT-FCT-03)", () => {
    const tight = snapshotFixture({ settings: { ...snapshotFixture().settings, bufferMinor: ngn(250_000) } });
    const flags = timelineView(tight, "cautious").days.map((d) => [d.date, d.flag]);
    expect(flags).toContainEqual(["2026-11-20", "below-buffer"]);
    expect(flags).toContainEqual(["2026-11-15", undefined]);
    const broke = snapshotFixture({ accounts: [{ ...snapshotFixture().accounts[0], balanceMinor: ngn(220_000) }] });
    expect(timelineView(broke, "cautious").days.find((d) => d.date === "2026-11-22")!.flag).toBe("below-zero");
  });

  it("carries late and overdue status for the row labels", () => {
    const view = timelineView(
      snapshotFixture({ occurrences: [{ ruleType: "income", ruleId: "salary", scheduledDate: "2026-11-25", status: "late", actualDate: "2026-12-01", overrideAmountMinor: null, overrideCertainty: null }] }),
      "cautious",
    );
    expect(view.days.find((d) => d.date === "2026-12-01")!.items[0]).toMatchObject({ name: "Salary", status: "late", scheduledDate: "2026-11-25" });
  });
});
