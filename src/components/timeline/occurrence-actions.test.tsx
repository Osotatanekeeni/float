// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { OccurrenceActions } from "./occurrence-actions";

afterEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
});

const salary = { ruleType: "income" as const, ruleId: "r1", scheduledDate: "2026-11-25", name: "Salary" };
const rent = { ruleType: "expense" as const, ruleId: "r2", scheduledDate: "2026-11-19", name: "Rent" };
const ok = () => vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));

describe("OccurrenceActions — FLT-INC-04, FLT-EXP-02 (button equivalents of swipe)", () => {
  it("offers income actions and records a receipt", async () => {
    const fetchSpy = ok();
    vi.stubGlobal("fetch", fetchSpy);
    render(<OccurrenceActions item={salary} />);
    await userEvent.click(screen.getByRole("button", { name: "Record Salary" }));
    expect(screen.queryByRole("button", { name: "Paid" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Received" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchSpy).toHaveBeenCalledWith("/api/occurrences/income/r1/2026-11-25", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "received" }) }));
  });

  it("offers expense actions: paid and skip", async () => {
    const fetchSpy = ok();
    vi.stubGlobal("fetch", fetchSpy);
    render(<OccurrenceActions item={rent} />);
    await userEvent.click(screen.getByRole("button", { name: "Record Rent" }));
    expect(screen.queryByRole("button", { name: "Received" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith("/api/occurrences/expense/r2/2026-11-19", expect.objectContaining({ body: JSON.stringify({ status: "skipped" }) })));
  });

  it("late asks for the new date before saving", async () => {
    const fetchSpy = ok();
    vi.stubGlobal("fetch", fetchSpy);
    render(<OccurrenceActions item={salary} />);
    await userEvent.click(screen.getByRole("button", { name: "Record Salary" }));
    await userEvent.click(screen.getByRole("button", { name: "Late" }));
    expect(fetchSpy).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("New expected date"), "2026-12-02");
    await userEvent.click(screen.getByRole("button", { name: "Save new date" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith("/api/occurrences/income/r1/2026-11-25", expect.objectContaining({ body: JSON.stringify({ status: "late", newDate: "2026-12-02" }) })));
  });

  it("shows the server's message when it fails, and doesn't refresh", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "already_settled", message: "This was already recorded." }), { status: 409 })));
    render(<OccurrenceActions item={rent} />);
    await userEvent.click(screen.getByRole("button", { name: "Record Rent" }));
    await userEvent.click(screen.getByRole("button", { name: "Paid" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This was already recorded.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("is a disclosure with accessible names and no violations", async () => {
    const { container } = render(<OccurrenceActions item={salary} />);
    const toggle = screen.getByRole("button", { name: "Record Salary" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect((await axe(container)).violations).toEqual([]);
  });
});
