// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommitmentForm } from "./commitment-form";

afterEach(() => vi.restoreAllMocks());
const accounts = [
  { id: "7d1e5f5a-3c1b-4a7e-9a40-2b1e0c9d8f11", name: "Current", currency: "NGN" },
  { id: "8e2f6a6b-4d2c-4b8f-8b51-3c2f1d0e9a22", name: "Savings", currency: "NGN" },
];
const expenses = [{ id: "9f3a7b7c-5e3d-4c9a-9c62-4d3a2e1f0b33", name: "Rent renewal" }];

describe("CommitmentForm — FLT-COM-01, 02", () => {
  it("creates a commitment linked to a bill, reserving from two accounts", async () => {
    const spy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "c" }), { status: 201 }));
    vi.stubGlobal("fetch", spy);
    const onSaved = vi.fn();
    render(<CommitmentForm accounts={accounts} expenses={expenses} currency="NGN" onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText("Name"), "Rent");
    await userEvent.type(screen.getByLabelText("Target (NGN)"), "600,000");
    await userEvent.selectOptions(screen.getByLabelText(/Pays this bill/), expenses[0].id);
    await userEvent.type(screen.getByLabelText("Reserve from Current"), "200,000");
    await userEvent.type(screen.getByLabelText("Reserve from Savings"), "50,000");
    await userEvent.click(screen.getByRole("button", { name: "Reserve money" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(JSON.parse(spy.mock.calls[0][1].body)).toEqual({
      name: "Rent",
      target: "600,000",
      linkedExpenseRuleId: expenses[0].id,
      reserve: [
        { accountId: accounts[0].id, amount: "200,000" },
        { accountId: accounts[1].id, amount: "50,000" },
      ],
    });
  });

  it("leaves out blank reservations and the optional fields", async () => {
    const spy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "c" }), { status: 201 }));
    vi.stubGlobal("fetch", spy);
    render(<CommitmentForm accounts={accounts} expenses={expenses} currency="NGN" onSaved={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Name"), "School fees");
    await userEvent.type(screen.getByLabelText("Target (NGN)"), "150,000");
    await userEvent.click(screen.getByRole("button", { name: "Reserve money" }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(JSON.parse(spy.mock.calls[0][1].body)).toEqual({ name: "School fees", target: "150,000", reserve: [] });
  });

  it("checks fields before sending", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    render(<CommitmentForm accounts={accounts} expenses={expenses} currency="NGN" onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Reserve money" }));
    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<CommitmentForm accounts={accounts} expenses={expenses} currency="NGN" onSaved={vi.fn()} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
