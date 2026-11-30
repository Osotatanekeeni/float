// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { AccountsList, type AccountRow } from "./accounts-list";

const rows: AccountRow[] = [
  { id: "1", name: "Current", type: "bank", currency: "NGN", balanceMinor: 41_500_000, includeInForecast: true },
  { id: "2", name: "Dollars", type: "foreign", currency: "USD", balanceMinor: 120_000, includeInForecast: false },
];

describe("AccountsList", () => {
  it("shows each account with its balance in whole units", () => {
    render(<AccountsList accounts={rows} />);
    expect(screen.getByRole("heading", { name: "Current" })).toBeInTheDocument();
    expect(screen.getByText("₦415,000")).toBeInTheDocument();
    expect(screen.getByText("$1,200")).toBeInTheDocument();
  });

  it("says in words, not just colour, when an account is excluded from forecasts", () => {
    render(<AccountsList accounts={rows} />);
    expect(screen.getAllByText("Not in forecasts")).toHaveLength(1);
  });

  it("has an empty state that points at the next step", () => {
    render(<AccountsList accounts={[]} />);
    expect(screen.getByText(/no accounts yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /add an account/i })).toHaveAttribute("href", "/accounts/new");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AccountsList accounts={rows} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
