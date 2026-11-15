// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";
import { TransactionsList, type TransactionRow } from "./transactions-list";

const rows: TransactionRow[] = [
  { id: "1", date: "2026-11-05", amountMinor: -1_250_000, kind: "expense", description: "Shoprite" },
  { id: "2", date: "2026-11-04", amountMinor: 15_000_000, kind: "income", description: "Client A" },
  { id: "3", date: "2026-11-03", amountMinor: -2_000_000, kind: "transfer_out", description: "Transfer" },
  { id: "4", date: "2026-11-01", amountMinor: 41_500_000, kind: "adjustment", description: "Opening balance" },
];

describe("TransactionsList", () => {
  it("shows date, description, kind and the signed amount in whole units", () => {
    render(<TransactionsList transactions={rows} currency="NGN" />);
    const first = screen.getAllByRole("listitem")[0];
    expect(within(first).getByText("Shoprite")).toBeInTheDocument();
    expect(within(first).getByText("Expense")).toBeInTheDocument();
    expect(within(first).getByText("-₦12,500")).toBeInTheDocument();
    expect(within(first).getByText("5 Nov 2026")).toBeInTheDocument();
  });

  it("labels each kind in words, so meaning never rests on colour", () => {
    render(<TransactionsList transactions={rows} currency="NGN" />);
    for (const label of ["Expense", "Income", "Transfer out", "Adjustment"]) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("+₦150,000")).toBeInTheDocument();
  });

  it("has an empty state", () => {
    render(<TransactionsList transactions={[]} currency="NGN" />);
    expect(screen.getByText(/no transactions yet/i)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<TransactionsList transactions={rows} currency="NGN" />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
