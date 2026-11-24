// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RuleForm } from "./rule-form";

afterEach(() => vi.restoreAllMocks());

const accounts = [
  { id: "7d1e5f5a-3c1b-4a7e-9a40-2b1e0c9d8f11", name: "Current account", currency: "NGN" },
  { id: "8e2f6a6b-4d2c-4b8f-8b51-3c2f1d0e9a22", name: "Domiciliary", currency: "USD" },
];
const created = () => vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "new" }), { status: 201 }));
const bodyOf = (spy: ReturnType<typeof vi.fn>) => JSON.parse(spy.mock.calls[0][1].body);

async function fillBasics(name: string, amount: string) {
  await userEvent.type(screen.getByLabelText("Name"), name);
  await userEvent.type(screen.getByLabelText(/^Amount/), amount);
}

describe("RuleForm: income (FLT-INC-01, 02)", () => {
  it("creates a monthly source with its certainty", async () => {
    const spy = created();
    vi.stubGlobal("fetch", spy);
    const onSaved = vi.fn();
    render(<RuleForm ruleType="income" accounts={accounts} today="2026-11-24" onSaved={onSaved} />);
    await fillBasics("Retainer", "420,000");
    await userEvent.selectOptions(screen.getByLabelText("How often"), "monthly");
    await userEvent.selectOptions(screen.getByLabelText("Day of the month"), "31");
    await userEvent.click(screen.getByRole("radio", { name: /estimated/i }));
    await userEvent.click(screen.getByRole("button", { name: "Add income" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(spy.mock.calls[0][0]).toBe("/api/income");
    expect(bodyOf(spy)).toEqual({
      name: "Retainer",
      accountId: accounts[0].id,
      amount: "420,000",
      certainty: "estimated",
      schedule: { kind: "monthly", start: "2026-11-24", day: 31 },
    });
  });

  it("builds each schedule kind", async () => {
    const spy = created();
    vi.stubGlobal("fetch", spy);
    render(<RuleForm ruleType="income" accounts={accounts} today="2026-11-24" onSaved={vi.fn()} />);
    await fillBasics("Gig", "10");
    await userEvent.selectOptions(screen.getByLabelText("How often"), "biweekly");
    await userEvent.clear(screen.getByLabelText("Starts"));
    await userEvent.type(screen.getByLabelText("Starts"), "2026-11-27");
    await userEvent.type(screen.getByLabelText(/Ends/), "2027-03-01");
    await userEvent.click(screen.getByRole("button", { name: "Add income" }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(bodyOf(spy).schedule).toEqual({ kind: "biweekly", start: "2026-11-27", end: "2027-03-01" });
  });

  it("takes irregular income as custom dates", async () => {
    const spy = created();
    vi.stubGlobal("fetch", spy);
    render(<RuleForm ruleType="income" accounts={accounts} today="2026-11-24" onSaved={vi.fn()} />);
    await fillBasics("Invoices", "50,000");
    await userEvent.selectOptions(screen.getByLabelText("How often"), "custom");
    await userEvent.type(screen.getByLabelText("Date 1"), "2026-12-05");
    await userEvent.click(screen.getByRole("button", { name: "Add another date" }));
    await userEvent.type(screen.getByLabelText("Date 2"), "2027-01-15");
    await userEvent.click(screen.getByRole("button", { name: "Add income" }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(bodyOf(spy).schedule).toEqual({ kind: "custom", dates: ["2026-12-05", "2027-01-15"] });
  });

  it("shows the account's currency next to the amount", async () => {
    render(<RuleForm ruleType="income" accounts={accounts} today="2026-11-24" onSaved={vi.fn()} />);
    expect(screen.getByLabelText("Amount (NGN)")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Account"), accounts[1].id);
    expect(screen.getByLabelText("Amount (USD)")).toBeInTheDocument();
  });

  it("checks fields before sending, with the shared schema", async () => {
    const spy = created();
    vi.stubGlobal("fetch", spy);
    render(<RuleForm ruleType="income" accounts={accounts} today="2026-11-24" onSaved={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add income" }));
    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
    expect(screen.getByText("Enter an amount")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it("shows the server's field errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "validation_failed", message: "x", fields: { amount: "Enter an amount above zero" } }), { status: 422 })));
    render(<RuleForm ruleType="income" accounts={accounts} today="2026-11-24" onSaved={vi.fn()} />);
    await fillBasics("Zero", "0");
    await userEvent.click(screen.getByRole("button", { name: "Add income" }));
    expect(await screen.findByText("Enter an amount above zero")).toBeInTheDocument();
  });
});

describe("RuleForm: expenses (FLT-EXP-01)", () => {
  it("asks for kind and category instead of certainty", async () => {
    const spy = created();
    vi.stubGlobal("fetch", spy);
    render(<RuleForm ruleType="expense" accounts={accounts} today="2026-11-24" onSaved={vi.fn()} />);
    expect(screen.queryByRole("radio", { name: /estimated/i })).not.toBeInTheDocument();
    await fillBasics("Netflix", "4,400");
    await userEvent.selectOptions(screen.getByLabelText("Kind"), "subscription");
    await userEvent.type(screen.getByLabelText(/Category/), "Leisure");
    await userEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0][0]).toBe("/api/expenses");
    expect(bodyOf(spy)).toEqual({ name: "Netflix", accountId: accounts[0].id, amount: "4,400", kind: "subscription", category: "Leisure", schedule: { kind: "once", date: "2026-11-24" } });
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<RuleForm ruleType="expense" accounts={accounts} today="2026-11-24" onSaved={vi.fn()} />);
    expect((await axe(container)).violations).toEqual([]);
  });
});
