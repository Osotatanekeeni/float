// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";
import { homeSummary } from "@/lib/home/home-summary";
import { snapshotFixture } from "@/lib/snapshot/fixtures";
import { SafeToSpendPanel } from "./safe-to-spend-panel";

const ngn = (major: number) => major * 100;

describe("SafeToSpendPanel — FLT-FCT-07, 09, FLT-COM-04", () => {
  it("leads with the total, then the per-day figure (D2)", () => {
    render(<SafeToSpendPanel summary={homeSummary(snapshotFixture())} />);
    const panel = screen.getByRole("region", { name: "Safe to spend" });
    expect(within(panel).getByText("₦167,000")).toBeInTheDocument();
    expect(within(panel).getByText(/about ₦8,350 a day for the 20 days until 25 Nov/i)).toBeInTheDocument();
  });

  it("explains what the figure counts, with the confirmed-income wording (D1)", () => {
    render(<SafeToSpendPanel summary={homeSummary(snapshotFixture())} />);
    expect(screen.getByText("Based on your current balance, reserved commitments and confirmed income.")).toBeInTheDocument();
  });

  it("shows total, reserved and available together", () => {
    render(<SafeToSpendPanel summary={homeSummary(snapshotFixture())} />);
    const figures = screen.getByRole("list", { name: "Your money" });
    expect(within(figures).getByText("Total").nextSibling).toHaveTextContent("₦500,000");
    expect(within(figures).getByText("Reserved").nextSibling).toHaveTextContent("₦200,000");
    expect(within(figures).getByText("Available").nextSibling).toHaveTextContent("₦300,000");
  });

  it("names the lowest point and the buffer", () => {
    render(<SafeToSpendPanel summary={homeSummary(snapshotFixture())} />);
    expect(screen.getByText(/lowest point ₦217,000 on 22 Nov, keeping your ₦50,000 buffer/i)).toBeInTheDocument();
  });

  it("is labelled as an estimate, not financial advice (FLT-FCT-09)", () => {
    render(<SafeToSpendPanel summary={homeSummary(snapshotFixture())} />);
    expect(screen.getByText(/an estimate based on your data, not financial advice/i)).toBeInTheDocument();
  });

  it("names a shortfall in words and with an icon, not colour alone", () => {
    render(<SafeToSpendPanel summary={homeSummary(snapshotFixture({ settings: { ...snapshotFixture().settings, bufferMinor: ngn(300_000) } }))} />);
    expect(screen.getByText("₦0")).toBeInTheDocument();
    expect(screen.getByText(/₦83,000 short of your buffer on 22 Nov/i)).toBeInTheDocument();
  });

  it("hides the per-day figure when no confirmed income is due, and says why", () => {
    const summary = homeSummary(snapshotFixture({ incomes: snapshotFixture().incomes.filter((i) => i.certainty !== "confirmed") }));
    render(<SafeToSpendPanel summary={summary} />);
    expect(screen.queryByText(/a day for/i)).not.toBeInTheDocument();
    expect(screen.getByText(/no confirmed income in the next 90 days/i)).toBeInTheDocument();
  });

  it("warns about missing and stale rates", () => {
    const summary = {
      ...homeSummary(snapshotFixture()),
      missingRates: [{ currency: "USD", accounts: ["Domiciliary"] }],
      staleRates: [{ currency: "EUR", effectiveDate: "2026-10-01" }],
    };
    render(<SafeToSpendPanel summary={summary} />);
    expect(screen.getByText(/add a USD rate to count Domiciliary/i)).toBeInTheDocument();
    expect(screen.getByText(/EUR rate is from 1 Oct/i)).toBeInTheDocument();
  });

  it("links to how the figure is worked out (DESIGN.md 7.1)", () => {
    render(<SafeToSpendPanel summary={homeSummary(snapshotFixture())} />);
    expect(screen.getByRole("link", { name: /see how this is worked out/i })).toHaveAttribute("href", "/safe-to-spend");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<SafeToSpendPanel summary={homeSummary(snapshotFixture())} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
