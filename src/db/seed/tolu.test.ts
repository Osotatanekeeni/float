import { describe, expect, it } from "vitest";
import { scheduleFromRRule, scheduleToRRule } from "@float/engine";
import { buildToluSeed, TOLU_EMAIL } from "./tolu";

const today = "2026-11-15";
const seed = buildToluSeed(today);
const balance = (key: string) => seed.accounts.find((a) => a.key === key)!.transactions.reduce((sum, t) => sum + t.amountMinor, 0);

describe("buildToluSeed (the guest demo profile, CLAUDE.md)", () => {
  it("is a freelancer with a naira current account, savings and a USD domiciliary account", () => {
    expect(seed.user.email).toBe(TOLU_EMAIL);
    expect(seed.accounts.map((a) => [a.name, a.currency, a.type])).toEqual([
      ["Current account", "NGN", "bank"],
      ["Savings", "NGN", "savings"],
      ["Domiciliary (USD)", "USD", "foreign"],
    ]);
  });

  it("is deterministic: the same day always gives the same data", () => {
    expect(buildToluSeed(today)).toEqual(buildToluSeed(today));
  });

  it("starts every account with an opening balance recorded as an adjustment", () => {
    for (const account of seed.accounts) {
      expect(account.transactions[0]).toMatchObject({ kind: "adjustment", description: "Opening balance" });
    }
  });

  it("covers a month of history ending today, with real calendar dates", () => {
    const dates = seed.accounts.flatMap((a) => a.transactions.map((t) => t.date));
    for (const d of dates) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(dates.every((d) => d <= today)).toBe(true);
    expect([...dates].sort()[0] >= "2026-10-15").toBe(true);
  });

  it("uses whole naira and whole dollars, since money displays without minor units", () => {
    for (const a of seed.accounts) for (const t of a.transactions) expect(Math.abs(t.amountMinor) % 100).toBe(0);
  });

  it("keeps every balance positive and the current account the largest naira balance", () => {
    for (const a of seed.accounts) expect(balance(a.key)).toBeGreaterThan(0);
    expect(balance("current")).toBeGreaterThan(balance("savings"));
  });

  it("has mixed income and expenses, and the transfer legs match and share a key", () => {
    const current = seed.accounts[0].transactions;
    expect(current.some((t) => t.kind === "income")).toBe(true);
    expect(current.some((t) => t.kind === "expense")).toBe(true);
    const out = current.filter((t) => t.kind === "transfer_out");
    const into = seed.accounts[1].transactions.filter((t) => t.kind === "transfer_in");
    expect(out).toHaveLength(1);
    expect(into).toHaveLength(1);
    expect(out[0].transferKey).toBe(into[0].transferKey);
    expect(out[0].amountMinor).toBe(-into[0].amountMinor);
  });
});

describe("Tolu's plan: rules, rates, reservations and scenarios", () => {
  it("has four income sources of mixed certainty, as the PRD describes", () => {
    expect(seed.incomes).toHaveLength(4);
    expect(new Set(seed.incomes.map((i) => i.certainty))).toEqual(new Set(["confirmed", "estimated", "uncertain"]));
    expect(seed.incomes.some((i) => i.account === "domiciliary")).toBe(true);
  });

  it("stores schedules as canonical rrule text the engine reads back", () => {
    for (const rule of [...seed.incomes, ...seed.expenses]) {
      const schedule = scheduleFromRRule(rule.rrule);
      expect(scheduleToRRule(schedule), rule.name).toBe(rule.rrule);
    }
  });

  it("has a month of bills, subscriptions and a loan, and rent reserved through a linked commitment", () => {
    const kinds = new Set(seed.expenses.map((e) => e.kind));
    for (const kind of ["bill", "subscription", "debt", "variable"]) expect(kinds.has(kind as never), kind).toBe(true);
    const rent = seed.commitments.find((c) => c.name === "Rent")!;
    expect(seed.expenses.some((e) => e.key === rent.linkedExpense)).toBe(true);
    expect(rent.reservations.reduce((s, r) => s + r.amountMinor, 0)).toBeGreaterThan(0);
  });

  it("has one late payment, moved to a later date", () => {
    expect(seed.occurrences).toEqual([expect.objectContaining({ ruleType: "income", status: "late" })]);
    const late = seed.occurrences[0];
    expect(late.actualDate > today && late.scheduledDate < today).toBe(true);
  });

  it("has a dated USD rate, a buffer, and keeps savings out of forecasts", () => {
    expect(seed.rates).toEqual([expect.objectContaining({ from: "USD", to: "NGN" })]);
    expect(seed.rates[0].effectiveDate <= today).toBe(true);
    expect(seed.user.bufferMinor).toBeGreaterThan(0);
    expect(seed.accounts.find((a) => a.key === "savings")!.includeInForecast).toBe(false);
  });

  it("has two saved scenarios, 'New laptop' and 'Client pays late'", () => {
    expect(seed.scenarios.map((s) => s.name)).toEqual(["New laptop", "Client pays late"]);
  });
});
