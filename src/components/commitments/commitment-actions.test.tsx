// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { CommitmentActions } from "./commitment-actions";

afterEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
});
const accounts = [
  { id: "cur", name: "Current", currency: "NGN" },
  { id: "sav", name: "Savings", currency: "NGN" },
];
const ok = () => vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));

describe("CommitmentActions — FLT-COM-03", () => {
  it("tops up from a chosen account", async () => {
    const spy = ok();
    vi.stubGlobal("fetch", spy);
    render(<CommitmentActions id="c1" name="Rent" accounts={accounts} />);
    await userEvent.click(screen.getByRole("button", { name: "Top up" }));
    await userEvent.selectOptions(screen.getByLabelText("From account"), "sav");
    await userEvent.type(screen.getByLabelText(/^Amount/), "50,000");
    await userEvent.click(screen.getByRole("button", { name: "Save top-up" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(spy).toHaveBeenCalledWith("/api/commitments/c1/reservations", expect.objectContaining({ body: JSON.stringify({ accountId: "sav", amount: "50,000", direction: "top-up" }) }));
  });

  it("reduces", async () => {
    const spy = ok();
    vi.stubGlobal("fetch", spy);
    render(<CommitmentActions id="c1" name="Rent" accounts={accounts} />);
    await userEvent.click(screen.getByRole("button", { name: "Reduce" }));
    await userEvent.type(screen.getByLabelText(/^Amount/), "10,000");
    await userEvent.click(screen.getByRole("button", { name: "Save reduction" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith("/api/commitments/c1/reservations", expect.objectContaining({ body: JSON.stringify({ accountId: "cur", amount: "10,000", direction: "reduce" }) })));
  });

  it("asks before releasing, inline rather than with a browser dialog", async () => {
    const spy = ok();
    vi.stubGlobal("fetch", spy);
    render(<CommitmentActions id="c1" name="Rent" accounts={accounts} />);
    await userEvent.click(screen.getByRole("button", { name: "Release" }));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByText(/the reserved money becomes available again/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Release Rent" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith("/api/commitments/c1/release", expect.objectContaining({ method: "POST" })));
  });

  it("shows the server's message when a reduction is too big", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "validation_failed", message: "x", fields: { amount: "That is more than this account holds for it" } }), { status: 422 })));
    render(<CommitmentActions id="c1" name="Rent" accounts={accounts} />);
    await userEvent.click(screen.getByRole("button", { name: "Reduce" }));
    await userEvent.type(screen.getByLabelText(/^Amount/), "9,999,999");
    await userEvent.click(screen.getByRole("button", { name: "Save reduction" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That is more than this account holds for it");
    expect(refresh).not.toHaveBeenCalled();
  });
});
