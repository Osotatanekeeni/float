// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { AccountActions } from "./account-actions";
import type { AccountRow } from "./accounts-list";

afterEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
});

const account: AccountRow = { id: "a1", name: "Current", type: "bank", currency: "NGN", balanceMinor: 0, includeInForecast: true };

describe("AccountActions: include in forecasts", () => {
  it("flips at once, before the server answers", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {}))); // never resolves
    render(<AccountActions account={account} />);
    const box = screen.getByLabelText("Include in forecasts");
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(box).not.toBeChecked();
  });

  it("sends the change and refreshes the list when it succeeds", async () => {
    const spy = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", spy);
    const { rerender } = render(<AccountActions account={account} />);
    await userEvent.click(screen.getByLabelText("Include in forecasts"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    rerender(<AccountActions account={{ ...account, includeInForecast: false }} />); // what router.refresh() delivers
    expect(spy.mock.calls[0][0]).toBe("/api/accounts/a1");
    expect(JSON.parse(spy.mock.calls[0][1].body)).toEqual({ includeInForecast: false });
    expect(screen.getByLabelText("Include in forecasts")).not.toBeChecked();
  });

  it("puts the box back and says so when the save fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "Account not found" }), { status: 404 })));
    render(<AccountActions account={account} />);
    await userEvent.click(screen.getByLabelText("Include in forecasts"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Account not found");
    await waitFor(() => expect(screen.getByLabelText("Include in forecasts")).toBeChecked());
    expect(refresh).not.toHaveBeenCalled();
  });
});
