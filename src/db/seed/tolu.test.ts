import { describe, expect, it } from "vitest";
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
