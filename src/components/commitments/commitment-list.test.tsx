// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import type { CommitmentDto } from "@/db/repos/commitments";
import { CommitmentList } from "./commitment-list";

const accounts = [
  { id: "cur", name: "Current", currency: "NGN", balanceMinor: 50_000_000 },
  { id: "sav", name: "Savings", currency: "NGN", balanceMinor: 10_000_000 },
];
const rent: CommitmentDto = {
  id: "c1",
  name: "Rent",
  targetMinor: 60_000_000,
  targetDate: "2027-01-07",
  linkedExpense: { id: "e1", name: "Rent renewal" },
  holdings: [{ accountId: "cur", accountName: "Current", currency: "NGN", amountMinor: 25_000_000 }],
  reservedMinor: 25_000_000,
};
const car: CommitmentDto = {
  id: "c2",
  name: "Car",
  targetMinor: 90_000_000,
  targetDate: null,
  linkedExpense: null,
  holdings: [{ accountId: "sav", accountName: "Savings", currency: "NGN", amountMinor: 30_000_000 }],
  reservedMinor: 30_000_000,
};

describe("CommitmentList — FLT-COM-01, 03, DESIGN.md 7.3", () => {
  it("shows target, reserved and remaining with a progress bar", () => {
    render(<CommitmentList commitments={[rent]} accounts={accounts} currency="NGN" />);
    const card = screen.getByRole("heading", { name: "Rent" }).closest("li")!;
    expect(card).toHaveTextContent("Target ₦600,000");
    expect(card).toHaveTextContent("Reserved ₦250,000");
    expect(card).toHaveTextContent("Remaining ₦350,000");
    expect(within(card).getByRole("progressbar", { name: /rent/i })).toHaveAttribute("aria-valuenow", "42");
  });

  it("names the bill it pays, the date, and where the money is held", () => {
    render(<CommitmentList commitments={[rent]} accounts={accounts} currency="NGN" />);
    const card = screen.getByRole("heading", { name: "Rent" }).closest("li")!;
    expect(card).toHaveTextContent("Pays Rent renewal");
    expect(card).toHaveTextContent("by 7 Jan 2027");
    expect(card).toHaveTextContent("Current: ₦250,000");
  });

  it("warns, in words, when more is reserved than an account holds", () => {
    render(<CommitmentList commitments={[rent, car]} accounts={accounts} currency="NGN" />);
    expect(screen.getByText(/more is reserved from Savings than it holds/i)).toBeInTheDocument();
    expect(screen.queryByText(/more is reserved from Current/i)).not.toBeInTheDocument();
  });

  it("has an empty state that explains reserving", () => {
    render(<CommitmentList commitments={[]} accounts={accounts} currency="NGN" />);
    expect(screen.getByText(/set money aside for rent/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /reserve money/i })).toHaveAttribute("href", "/commitments/new");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<CommitmentList commitments={[rent, car]} accounts={accounts} currency="NGN" />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
