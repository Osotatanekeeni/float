// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportForm } from "./import-form";

afterEach(() => vi.restoreAllMocks());

const file = (text: string, name = "statement.csv") => new File([text], name, { type: "text/csv" });

const previewBody = {
  mapping: { date: 0, description: 1, amount: { kind: "split", debit: 2, credit: 3 }, dateFormat: "DD/MM/YYYY" },
  counts: { new: 1, duplicate: 1, invalid: 1 },
  rows: [
    { row: 1, status: "new", date: "2026-11-03", amountMinor: -1_250_000, description: "Shoprite" },
    { row: 2, status: "duplicate", date: "2026-11-04", amountMinor: 15_000_000, description: "Client A" },
    { row: 3, status: "invalid", reason: "date" },
  ],
};

function stubFetch(...responses: [number, unknown][]) {
  const spy = vi.fn();
  for (const [status, body] of responses) spy.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", spy);
  return spy;
}

describe("ImportForm", () => {
  it("shows a preview with duplicates and unreadable rows flagged in words", async () => {
    stubFetch([200, previewBody]);
    render(<ImportForm accountId="a1" currency="NGN" onDone={() => {}} />);
    await userEvent.upload(screen.getByLabelText(/csv file/i), file("Date,Description\n"));
    expect(await screen.findByText("1 new")).toBeInTheDocument();
    expect(screen.getByText("1 already in this account")).toBeInTheDocument();
    expect(screen.getByText("1 could not be read")).toBeInTheDocument();
    expect(screen.getByText("Shoprite")).toBeInTheDocument();
    expect(screen.getByText("-₦12,500")).toBeInTheDocument();
    expect(screen.getByText("Already in this account")).toBeInTheDocument();
    expect(screen.getByText(/row 3: the date could not be read/i)).toBeInTheDocument();
  });

  it("imports only after you confirm, then reports done", async () => {
    const spy = stubFetch([200, previewBody], [201, { imported: 1, skipped: 2 }]);
    const onDone = vi.fn();
    render(<ImportForm accountId="a1" currency="NGN" onDone={onDone} />);
    await userEvent.upload(screen.getByLabelText(/csv file/i), file("Date,Description\n"));
    await userEvent.click(await screen.findByRole("button", { name: /import 1 new transaction/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(spy.mock.calls[1][0]).toBe("/api/accounts/a1/import");
    expect(Object.keys(JSON.parse(spy.mock.calls[1][1].body)).sort()).toEqual(["csv", "mapping"]);
  });

  it("disables import when there is nothing new", async () => {
    stubFetch([200, { ...previewBody, counts: { new: 0, duplicate: 2, invalid: 0 }, rows: previewBody.rows.slice(1, 2) }]);
    render(<ImportForm accountId="a1" currency="NGN" onDone={() => {}} />);
    await userEvent.upload(screen.getByLabelText(/csv file/i), file("x"));
    expect(await screen.findByRole("button", { name: /nothing new to import/i })).toBeDisabled();
  });

  it("asks which columns to use when they cannot be detected", async () => {
    const spy = stubFetch(
      [422, { code: "mapping_required", message: "Tell Float which columns hold the date and amount", headers: ["When", "What", "How much"] }],
      [200, previewBody],
    );
    render(<ImportForm accountId="a1" currency="NGN" onDone={() => {}} />);
    await userEvent.upload(screen.getByLabelText(/csv file/i), file("When,What,How much\n2026-11-02,Rent,-5\n"));
    await userEvent.selectOptions(await screen.findByLabelText("Date column"), "When");
    await userEvent.selectOptions(screen.getByLabelText("Amount column"), "How much");
    await userEvent.click(screen.getByRole("button", { name: /preview/i }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(JSON.parse(spy.mock.calls[1][1].body).mapping).toMatchObject({ date: 0, amount: { kind: "signed", column: 2 } });
  });

  it("shows the server's message for an unreadable file", async () => {
    stubFetch([422, { code: "csv_unreadable", message: "The file could not be read as a CSV" }]);
    render(<ImportForm accountId="a1" currency="NGN" onDone={() => {}} />);
    await userEvent.upload(screen.getByLabelText(/csv file/i), file("junk"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The file could not be read as a CSV");
  });
});
