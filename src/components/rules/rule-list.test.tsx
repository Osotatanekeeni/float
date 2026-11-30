// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";
import { snapshotFixture } from "@/lib/snapshot/fixtures";
import { RuleList } from "./rule-list";

describe("RuleList — the Plan screen (PRD: rules with next occurrence and certainty)", () => {
  it("shows each income source with amount, schedule, next date, account and certainty", () => {
    render(<RuleList ruleType="income" snapshot={snapshotFixture({ today: "2026-11-05" })} />);
    const salary = screen.getByRole("heading", { name: "Salary" }).closest("li")!;
    expect(salary).toHaveTextContent("₦400,000");
    expect(salary).toHaveTextContent("Once, on 25 Nov 2026");
    expect(salary).toHaveTextContent("Next: 25 Nov");
    expect(salary).toHaveTextContent("Current");
    expect(within(salary).getByText("Confirmed")).toBeInTheDocument();
  });

  it("shows expenses with their kind and whether they are paused (FLT-EXP-03)", () => {
    const snap = snapshotFixture();
    snap.expenses[0] = { ...snap.expenses[0], paused: true };
    render(<RuleList ruleType="expense" snapshot={snap} />);
    const electricity = screen.getByRole("heading", { name: "Electricity" }).closest("li")!;
    expect(electricity).toHaveTextContent("Bill");
    expect(within(electricity).getByText("Paused")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Loan repayment" }).closest("li")).toHaveTextContent("Debt repayment");
  });

  it("says when nothing more is due", () => {
    render(<RuleList ruleType="income" snapshot={snapshotFixture({ today: "2026-12-01" })} />);
    expect(screen.getByRole("heading", { name: "Salary" }).closest("li")).toHaveTextContent("Nothing more due");
  });

  it("has an empty state pointing at the form", () => {
    render(<RuleList ruleType="expense" snapshot={snapshotFixture({ expenses: [] })} />);
    expect(screen.getByRole("link", { name: /add an expense/i })).toHaveAttribute("href", "/expenses/new");
  });

  it("asks for an account first when there are none", () => {
    render(<RuleList ruleType="income" snapshot={snapshotFixture({ accounts: [], incomes: [] })} />);
    expect(screen.getByRole("link", { name: /add an account/i })).toHaveAttribute("href", "/accounts/new");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<RuleList ruleType="income" snapshot={snapshotFixture()} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
