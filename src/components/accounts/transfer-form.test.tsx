// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountRow } from "./accounts-list";
import { TransferForm } from "./transfer-form";

afterEach(() => vi.restoreAllMocks());

const accounts: AccountRow[] = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Current", type: "bank", currency: "NGN", balanceMinor: 100_000_000, includeInForecast: true },
  { id: "22222222-2222-4222-8222-222222222222", name: "Savings", type: "savings", currency: "NGN", balanceMinor: 0, includeInForecast: true },
  { id: "33333333-3333-4333-8333-333333333333", name: "Dollars", type: "foreign", currency: "USD", balanceMinor: 50_000, includeInForecast: true },
];

function mockFetch(status: number, body: unknown) {
  const spy = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", spy);
  return spy;
}

describe("TransferForm", () => {
  it("asks for an exchange rate only when the currencies differ", async () => {
    render(<TransferForm accounts={accounts} onDone={() => {}} />);
    expect(screen.queryByLabelText(/exchange rate/i)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("To"), accounts[2].id);
    expect(screen.getByLabelText(/exchange rate/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/rate date/i)).toBeInTheDocument();
  });

  it("will not send a transfer to the same account", async () => {
    const spy = mockFetch(201, {});
    render(<TransferForm accounts={accounts} onDone={() => {}} />);
    await userEvent.selectOptions(screen.getByLabelText("To"), accounts[0].id);
    await userEvent.type(screen.getByLabelText(/amount/i), "100");
    await userEvent.click(screen.getByRole("button", { name: /move money/i }));
    expect(await screen.findByText("Choose two different accounts")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it("asks for a destination account before sending", async () => {
    const spy = mockFetch(201, {});
    render(<TransferForm accounts={accounts} onDone={() => {}} />);
    await userEvent.type(screen.getByLabelText(/amount/i), "100");
    await userEvent.click(screen.getByRole("button", { name: /move money/i }));
    expect(await screen.findByText("Choose an account")).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it("posts a same-currency transfer", async () => {
    const spy = mockFetch(201, { ok: true });
    const onDone = vi.fn();
    render(<TransferForm accounts={accounts} onDone={onDone} />);
    await userEvent.selectOptions(screen.getByLabelText("To"), accounts[1].id);
    await userEvent.type(screen.getByLabelText(/amount/i), "300,000");
    await userEvent.click(screen.getByRole("button", { name: /move money/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(spy.mock.calls[0][0]).toBe("/api/transfers");
    expect(JSON.parse(spy.mock.calls[0][1].body)).toEqual({ fromAccountId: accounts[0].id, toAccountId: accounts[1].id, amount: "300,000" });
  });

  it("posts the rate with its date for a cross-currency transfer", async () => {
    const spy = mockFetch(201, { ok: true });
    render(<TransferForm accounts={accounts} onDone={() => {}} today="2026-11-15" />);
    await userEvent.selectOptions(screen.getByLabelText("From"), accounts[2].id);
    await userEvent.selectOptions(screen.getByLabelText("To"), accounts[0].id);
    await userEvent.type(screen.getByLabelText(/amount/i), "100");
    await userEvent.type(screen.getByLabelText(/exchange rate/i), "1500");
    await userEvent.click(screen.getByRole("button", { name: /move money/i }));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(JSON.parse(spy.mock.calls[0][1].body).rate).toEqual({ value: "1500", effectiveDate: "2026-11-15" });
  });

  it("shows the server's message when it refuses", async () => {
    mockFetch(422, { code: "validation_failed", message: "x", fields: { amount: "Enter an amount above zero" } });
    render(<TransferForm accounts={accounts} onDone={() => {}} />);
    await userEvent.selectOptions(screen.getByLabelText("To"), accounts[1].id);
    await userEvent.type(screen.getByLabelText(/amount/i), "0");
    await userEvent.click(screen.getByRole("button", { name: /move money/i }));
    expect(await screen.findByText("Enter an amount above zero")).toBeInTheDocument();
  });
});
