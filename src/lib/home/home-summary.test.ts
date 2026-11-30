import { describe, expect, it } from "vitest";
import { snapshotFixture, fixtureIds } from "@/lib/snapshot/fixtures";
import { homeSummary } from "./home-summary";

const ngn = (major: number) => major * 100;

describe("homeSummary() — FLT-FCT-07, FLT-COM-04", () => {
  it("gives the worked example's figures: ₦167,000, ₦8,350 a day for 20 days", () => {
    const s = homeSummary(snapshotFixture());
    expect(s.currency).toBe("NGN");
    expect(s.safeToSpendMinor).toBe(ngn(167_000));
    expect(s.perDay).toEqual({ amountMinor: ngn(8_350), days: 20, until: "2026-11-25" });
    expect(s.lowest).toEqual({ date: "2026-11-22", balanceMinor: ngn(217_000) });
    expect(s.bufferMinor).toBe(ngn(50_000));
    expect(s.shortfallMinor).toBeUndefined();
    expect({ total: s.totalMinor, reserved: s.reservedMinor, available: s.availableMinor }).toEqual({ total: ngn(500_000), reserved: ngn(200_000), available: ngn(300_000) });
    expect(s.state).toBe("ready");
  });

  it("names the shortfall when the lowest point falls below the buffer", () => {
    const s = homeSummary(snapshotFixture({ settings: { ...snapshotFixture().settings, bufferMinor: ngn(300_000) } }));
    expect(s.safeToSpendMinor).toBe(0);
    expect(s.shortfallMinor).toBe(ngn(83_000));
  });

  it("names the accounts left out for want of a rate", () => {
    const s = homeSummary(snapshotFixture({ accounts: [...snapshotFixture().accounts, { id: fixtureIds.dom, name: "Domiciliary", type: "foreign", currency: "USD", balanceMinor: 1, includeInForecast: true }] }));
    expect(s.missingRates).toEqual([{ currency: "USD", accounts: ["Domiciliary"] }]);
  });

  it("reports stale rates with their date", () => {
    const s = homeSummary(
      snapshotFixture({
        accounts: [...snapshotFixture().accounts, { id: fixtureIds.dom, name: "Dom", type: "foreign", currency: "USD", balanceMinor: 1, includeInForecast: true }],
        rates: [{ from: "USD", to: "NGN", rate: "1500", effectiveDate: "2026-10-01", sourceNote: null }],
      }),
    );
    expect(s.staleRates).toEqual([{ currency: "USD", effectiveDate: "2026-10-01" }]);
  });

  it("knows when there is nothing to plan with yet", () => {
    expect(homeSummary(snapshotFixture({ accounts: [], incomes: [], expenses: [], commitments: [], reservations: [] })).state).toBe("no-accounts");
    expect(homeSummary(snapshotFixture({ incomes: [], expenses: [], commitments: [], reservations: [] })).state).toBe("no-plan");
  });
});
