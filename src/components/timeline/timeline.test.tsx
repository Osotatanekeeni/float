// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import { snapshotFixture } from "@/lib/snapshot/fixtures";
import { Timeline } from "./timeline";

describe("Timeline — FLT-FCT-01, 02, 03", () => {
  it("lists items by day with amounts and the running balance", () => {
    render(<Timeline snapshot={snapshotFixture()} />);
    const day = screen.getByRole("listitem", { name: /22 Nov/ });
    expect(within(day).getByText("Loan repayment")).toBeInTheDocument();
    expect(within(day).getByText("−₦30,000")).toBeInTheDocument();
    expect(within(day).getByText(/₦217,000/)).toBeInTheDocument();
  });

  it("starts from available today and ends on the 90-day figure", () => {
    render(<Timeline snapshot={snapshotFixture()} />);
    expect(screen.getByText(/available today/i).parentElement).toHaveTextContent("₦300,000");
    expect(screen.getByText(/in 90 days, 3 Feb 2027/i).parentElement).toHaveTextContent("₦617,000");
  });

  it("shows income the mode leaves out as not counted, and toggling the mode updates the running balance", async () => {
    render(<Timeline snapshot={snapshotFixture()} />);
    const day = () => screen.getByRole("listitem", { name: /10 Nov/ });
    expect(within(day()).getByText(/not counted in cautious/i)).toBeInTheDocument();
    expect(within(day()).getByText(/₦280,000/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /expected/i }));
    expect(within(day()).queryByText(/not counted/i)).not.toBeInTheDocument();
    expect(within(day()).getByText(/₦430,000/)).toBeInTheDocument();
  });

  it("starts in the user's default mode", () => {
    render(<Timeline snapshot={snapshotFixture({ settings: { ...snapshotFixture().settings, defaultMode: "optimistic" } })} />);
    expect(screen.getByRole("radio", { name: /optimistic/i })).toBeChecked();
  });

  it("labels days below the buffer in words and with an icon, not colour alone", () => {
    render(<Timeline snapshot={snapshotFixture({ settings: { ...snapshotFixture().settings, bufferMinor: 25_000_000 } })} />);
    expect(within(screen.getByRole("listitem", { name: /20 Nov/ })).getByText(/below your buffer/i)).toBeInTheDocument();
  });

  it("says when rent is paid from its reservation", () => {
    render(<Timeline snapshot={snapshotFixture()} />);
    expect(within(screen.getByRole("listitem", { name: /19 Nov/ })).getByText(/paid from reserved money/i)).toBeInTheDocument();
  });

  it("every row can be recorded, with the right actions for its kind", () => {
    render(<Timeline snapshot={snapshotFixture()} />);
    expect(screen.getByRole("button", { name: "Record Salary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record Rent" })).toBeInTheDocument();
  });

  it("has an empty state when nothing is scheduled", () => {
    render(<Timeline snapshot={snapshotFixture({ incomes: [], expenses: [] })} />);
    expect(screen.getByText(/nothing scheduled in the next 90 days/i)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Timeline snapshot={snapshotFixture()} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
