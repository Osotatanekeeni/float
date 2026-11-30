import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/db/client";
import { accountBalance, createAccountWithOpeningBalance, listAccountTransactions } from "@/db/repos/accounts";
import { createTransfer } from "@/db/repos/transfers";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";

const app = appDb(1);
let admin: Pool;
let alice: string;
let bob: string;

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `tr-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `tr-bob-${stamp}@example.test`);
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

const open = (userId: string, currency: string, openingMinor: number, name: string) =>
  withUser(app.db, userId, (tx) =>
    createAccountWithOpeningBalance(tx, userId, { name, type: "bank", currency, openingBalanceMinor: openingMinor, date: "2026-11-01" }),
  );

const balance = (userId: string, id: string) => withUser(app.db, userId, (tx) => accountBalance(tx, userId, id));

describe("FLT-ACC-04 same-currency transfer", () => {
  it("creates two linked transactions and leaves the combined total unchanged", async () => {
    const from = await open(alice, "NGN", 1_000_000, "Current");
    const to = await open(alice, "NGN", 200_000, "Savings");
    const result = await withUser(app.db, alice, (tx) =>
      createTransfer(tx, alice, { fromAccountId: from.id, toAccountId: to.id, amountMinor: 300_000, date: "2026-11-05" }),
    );
    expect(result).toMatchObject({ ok: true, sentMinor: 300_000, receivedMinor: 300_000 });
    expect(await balance(alice, from.id)).toBe(700_000);
    expect(await balance(alice, to.id)).toBe(500_000);

    const out = (await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, from.id)))[0];
    const incoming = (await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, to.id)))[0];
    expect(out).toMatchObject({ kind: "transfer_out", amountMinor: -300_000 });
    expect(incoming).toMatchObject({ kind: "transfer_in", amountMinor: 300_000 });
    expect(out.transferGroupId).not.toBeNull();
    expect(out.transferGroupId).toBe(incoming.transferGroupId);
  });

  it("rejects a transfer to the same account and non-positive amounts", async () => {
    const a = await open(alice, "NGN", 1_000, "Same");
    const run = (amountMinor: number, toId = a.id) =>
      withUser(app.db, alice, (tx) => createTransfer(tx, alice, { fromAccountId: a.id, toAccountId: toId, amountMinor, date: "2026-11-05" }));
    expect(await run(100)).toEqual({ ok: false, reason: "same_account" });
    const b = await open(alice, "NGN", 0, "Other");
    expect(await run(0, b.id)).toEqual({ ok: false, reason: "invalid_amount" });
    expect(await run(-5, b.id)).toEqual({ ok: false, reason: "invalid_amount" });
    expect(await balance(alice, a.id)).toBe(1_000);
  });
});

describe("FLT-ACC-04 cross-currency transfer", () => {
  it("converts at the rate entered and labels both legs with it", async () => {
    const usd = await open(alice, "USD", 100_000, "Domiciliary");
    const ngn = await open(alice, "NGN", 0, "Naira");
    const result = await withUser(app.db, alice, (tx) =>
      createTransfer(tx, alice, {
        fromAccountId: usd.id,
        toAccountId: ngn.id,
        amountMinor: 10_000,
        date: "2026-11-05",
        rate: { value: "1500", effectiveDate: "2026-11-04" },
      }),
    );
    expect(result).toMatchObject({ ok: true, sentMinor: 10_000, receivedMinor: 15_000_000 });
    expect(await balance(alice, usd.id)).toBe(90_000);
    expect(await balance(alice, ngn.id)).toBe(15_000_000);
    const [leg] = await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, ngn.id));
    expect(leg.description).toContain("1 USD = 1500 NGN");
    expect(leg.description).toContain("2026-11-04");
  });

  it("requires a rate when the currencies differ", async () => {
    const usd = await open(alice, "USD", 1_000, "USD no rate");
    const ngn = await open(alice, "NGN", 0, "NGN no rate");
    const result = await withUser(app.db, alice, (tx) =>
      createTransfer(tx, alice, { fromAccountId: usd.id, toAccountId: ngn.id, amountMinor: 100, date: "2026-11-05" }),
    );
    expect(result).toEqual({ ok: false, reason: "rate_required" });
    expect(await balance(alice, usd.id)).toBe(1_000);
  });

  it("rolls both legs back if the second one cannot be stored", async () => {
    const usd = await open(alice, "USD", 1_000, "Atomic USD");
    const jpy = await open(alice, "JPY", 0, "Atomic JPY");
    const attempt = withUser(app.db, alice, (tx) =>
      createTransfer(tx, alice, {
        fromAccountId: usd.id,
        toAccountId: jpy.id,
        amountMinor: 10_000_000_000,
        date: "2026-11-05",
        rate: { value: "9999999999", effectiveDate: "2026-11-04" },
      }),
    );
    await expect(attempt).rejects.toThrow();
    expect(await balance(alice, usd.id)).toBe(1_000);
  });
});

describe("transfers and other users (permission tests)", () => {
  it("cannot move money out of, or into, someone else's account", async () => {
    const mine = await open(alice, "NGN", 5_000, "Mine");
    const theirs = await open(bob, "NGN", 5_000, "Theirs");
    const run = (from: string, to: string) =>
      withUser(app.db, alice, (tx) => createTransfer(tx, alice, { fromAccountId: from, toAccountId: to, amountMinor: 100, date: "2026-11-05" }));
    expect(await run(theirs.id, mine.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await run(mine.id, theirs.id)).toEqual({ ok: false, reason: "not_found" });
    const { rows } = await admin.query("SELECT COALESCE(SUM(amount_minor),0)::bigint AS t FROM transactions WHERE account_id = ANY($1)", [[mine.id, theirs.id]]);
    expect(Number(rows[0].t)).toBe(10_000);
  });
});
