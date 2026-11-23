// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";
import { breakdownView } from "@/lib/breakdown/breakdown-view";
import { fixtureIds, snapshotFixture } from "@/lib/snapshot/fixtures";
import { Breakdown } from "./breakdown";

const view = () => breakdownView(snapshotFixture());
const step = (label: RegExp) => screen.getByText(label).closest("div")!;

describe("Breakdown — FLT-FCT-08, 09", () => {
  it("walks from total to the headline, step by step", () => {
    render(<Breakdown view={view()} />);
    const steps = screen.getByRole("region", { name: /how it adds up/i });
    expect(within(steps).getByText("Total in your accounts").closest("div")).toHaveTextContent("₦500,000");
    expect(step(/^Reserved for commitments/)).toHaveTextContent("−₦200,000");
    expect(step(/^Available today/)).toHaveTextContent("₦300,000");
    expect(step(/^Bills and confirmed income to 22 Nov/)).toHaveTextContent("−₦83,000");
    expect(step(/^Lowest point, 22 Nov/)).toHaveTextContent("₦217,000");
    expect(step(/^Your buffer/)).toHaveTextContent("−₦50,000");
    expect(step(/^Safe to spend/)).toHaveTextContent("₦167,000");
  });

  it("lists each item that leads to the lowest day, and says when rent comes from its reservation", () => {
    render(<Breakdown view={view()} />);
    const list = screen.getByRole("list", { name: /items to the lowest day/i });
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(within(list).getByText("Loan repayment").closest("li")).toHaveTextContent("−₦30,000");
    expect(within(list).getByText("Rent").closest("li")).toHaveTextContent(/paid from reserved money/i);
    expect(screen.getByText(/1 more item after 22 Nov can't lower the lowest point/i)).toBeInTheDocument();
  });

  it("says how much of a bill the reservation covers when it covers only part", () => {
    const partial = breakdownView(snapshotFixture({ reservations: [{ commitmentId: "rent-reserve", accountId: fixtureIds.current, amountMinor: 15_000_000 }] }));
    render(<Breakdown view={partial} />);
    const rent = within(screen.getByRole("list", { name: /items to the lowest day/i })).getByText("Rent").closest("li")!;
    expect(rent).toHaveTextContent("₦150,000 of ₦200,000 paid from reserved money");
    expect(rent).toHaveTextContent("−₦50,000");
  });

  it("explains income that isn't counted", () => {
    render(<Breakdown view={view()} />);
    const list = screen.getByRole("list", { name: /not counted/i });
    expect(within(list).getByText("Freelance payment").closest("li")).toHaveTextContent(/estimated income is never counted in Safe-to-Spend/i);
  });

  it("shows rates with their date and source, flags stale ones, and lists assumptions", () => {
    const v = breakdownView(
      snapshotFixture({
        accounts: [...snapshotFixture().accounts, { id: fixtureIds.dom, name: "Dom", type: "foreign", currency: "USD", balanceMinor: 100_00, includeInForecast: true }],
        rates: [{ from: "USD", to: "NGN", rate: "1500.50000000", effectiveDate: "2026-10-20", sourceNote: "Bank app" }],
      }),
    );
    render(<Breakdown view={v} />);
    expect(screen.getByText(/1 USD = 1500.5 NGN/)).toBeInTheDocument();
    expect(screen.getByText(/from 20 Oct, Bank app/i)).toBeInTheDocument();
    expect(screen.getByText(/older than a week/i)).toBeInTheDocument();
    expect(screen.getByText(/the next 90 days, to 3 Feb 2027/i)).toBeInTheDocument();
  });

  it("names a shortfall", () => {
    render(<Breakdown view={breakdownView(snapshotFixture({ settings: { ...snapshotFixture().settings, bufferMinor: 30_000_000 } }))} />);
    expect(screen.getByText(/₦83,000 short of your buffer/i)).toBeInTheDocument();
  });

  it("is labelled as an estimate, not financial advice", () => {
    render(<Breakdown view={view()} />);
    expect(screen.getByText(/an estimate based on your data, not financial advice/i)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Breakdown view={view()} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
