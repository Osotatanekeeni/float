// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountForm } from "./account-form";

afterEach(() => vi.restoreAllMocks());

function mockFetch(status: number, body: unknown) {
  const spy = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", spy);
  return spy;
}

describe("AccountForm", () => {
  it("shows field errors before sending anything", async () => {
    const fetchSpy = mockFetch(201, {});
    render(<AccountForm onCreated={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /add account/i }));
    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("posts the form and reports success", async () => {
    const fetchSpy = mockFetch(201, { id: "a1" });
    const onCreated = vi.fn();
    render(<AccountForm onCreated={onCreated} />);
    await userEvent.type(screen.getByLabelText("Account name"), "Current");
    await userEvent.type(screen.getByLabelText(/opening balance/i), "415,000");
    await userEvent.click(screen.getByRole("button", { name: /add account/i }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("/api/accounts");
    expect(JSON.parse(init.body)).toMatchObject({ name: "Current", currency: "NGN", openingBalance: "415,000" });
  });

  it("shows the server's field errors", async () => {
    mockFetch(422, { code: "validation_failed", message: "Check the highlighted fields", fields: { openingBalance: "Too many decimal places for NGN (max 2)" }, requestId: "r" });
    render(<AccountForm onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText("Account name"), "Current");
    await userEvent.type(screen.getByLabelText(/opening balance/i), "1.234");
    await userEvent.click(screen.getByRole("button", { name: /add account/i }));
    expect(await screen.findByText(/too many decimal places/i)).toBeInTheDocument();
  });

  it("shows a clear message when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    render(<AccountForm onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText("Account name"), "Current");
    await userEvent.click(screen.getByRole("button", { name: /add account/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not save/i);
  });
});
