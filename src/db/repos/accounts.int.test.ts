import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/db/client";
import {
  accountBalance,
  correctBalance,
  forecastTotals,
  setIncludeInForecast,
  createAccountWithOpeningBalance,
  listAccountTransactions,
  updateAccountCurrency,
} from "@/db/repos/accounts";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";

const app = appDb(1);
let admin: Pool;
let alice: string;
let bob: string;

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `acc-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `acc-bob-${stamp}@example.test`);
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

const open = (userId: string, openingMinor: number, name = "Current") =>
  withUser(app.db, userId, (tx) =>
    createAccountWithOpeningBalance(tx, userId, {
      name,
      type: "bank",
      currency: "NGN",
      openingBalanceMinor: openingMinor,
      date: "2026-11-01",
    }),
  );

describe("FLT-ACC-01 create account with opening balance", () => {
  it("records the opening balance as the first adjustment transaction", async () => {
    const account = await open(alice, 41_500_000);
    const history = await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, account.id));
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ kind: "adjustment", amountMinor: 41_500_000, date: "2026-11-01" });
  });

  it("creates no transaction for a zero opening balance", async () => {
    const account = await open(alice, 0, "Empty");
    const history = await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, account.id));
    expect(history).toEqual([]);
  });

  it("rolls the account back if the opening transaction fails", async () => {
    const failing = withUser(app.db, alice, (tx) =>
      createAccountWithOpeningBalance(tx, alice, {
        name: "Too big",
        type: "bank",
        currency: "NGN",
        openingBalanceMinor: Number.MAX_SAFE_INTEGER,
        date: "2026-11-01",
      }),
    );
    await expect(failing).rejects.toThrow();
    const names = await admin.query("SELECT 1 FROM accounts WHERE user_id = $1 AND name = 'Too big'", [alice]);
    expect(names.rowCount).toBe(0);
  });
});

describe("FLT-ACC-02 balance equals the sum of its transactions", () => {
  it("matches the stored transactions after a correction", async () => {
    const account = await open(alice, 100_000, "Ledger");
    await withUser(app.db, alice, (tx) => correctBalance(tx, alice, account.id, { enteredMinor: 70_000, date: "2026-11-02" }));
    const balance = await withUser(app.db, alice, (tx) => accountBalance(tx, alice, account.id));
    const { rows } = await admin.query("SELECT COALESCE(SUM(amount_minor), 0)::bigint AS total FROM transactions WHERE account_id = $1", [account.id]);
    expect(balance).toBe(70_000);
    expect(balance).toBe(Number(rows[0].total));
  });

  it("is zero for an account with no transactions", async () => {
    const account = await open(alice, 0, "Zero");
    expect(await withUser(app.db, alice, (tx) => accountBalance(tx, alice, account.id))).toBe(0);
  });
});

describe("FLT-ACC-03 balance correction", () => {
  it("entering 412,300 when Float shows 415,000 creates a -2,700 adjustment", async () => {
    const account = await open(alice, 41_500_000, "Bank");
    const result = await withUser(app.db, alice, (tx) =>
      correctBalance(tx, alice, account.id, { enteredMinor: 41_230_000, date: "2026-11-03" }),
    );
    expect(result?.adjustmentMinor).toBe(-270_000);
    const history = await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, account.id));
    expect(history.map((t) => [t.kind, t.amountMinor])).toEqual([
      ["adjustment", -270_000],
      ["adjustment", 41_500_000],
    ]);
  });

  it("adds nothing when the entered balance already matches", async () => {
    const account = await open(alice, 5_000, "Same");
    const result = await withUser(app.db, alice, (tx) =>
      correctBalance(tx, alice, account.id, { enteredMinor: 5_000, date: "2026-11-03" }),
    );
    expect(result?.adjustmentMinor).toBe(0);
    const history = await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, account.id));
    expect(history).toHaveLength(1);
  });
});

describe("account currency is locked once transactions exist", () => {
  it("blocks a currency change after the opening balance", async () => {
    const account = await open(alice, 1_000, "Locked");
    const change = await withUser(app.db, alice, (tx) => updateAccountCurrency(tx, alice, account.id, "USD"));
    expect(change).toEqual({ ok: false, reason: "has_transactions" });
  });

  it("allows it while the account is empty", async () => {
    const account = await open(alice, 0, "Fresh");
    const change = await withUser(app.db, alice, (tx) => updateAccountCurrency(tx, alice, account.id, "USD"));
    expect(change).toEqual({ ok: true });
  });
});

describe("another user's account (permission tests)", () => {
  it("cannot read, correct or re-currency someone else's account", async () => {
    const account = await open(alice, 9_000, "Private");
    expect(await withUser(app.db, bob, (tx) => listAccountTransactions(tx, bob, account.id))).toEqual([]);
    expect(await withUser(app.db, bob, (tx) => accountBalance(tx, bob, account.id))).toBeUndefined();
    expect(await withUser(app.db, bob, (tx) => correctBalance(tx, bob, account.id, { enteredMinor: 0, date: "2026-11-03" }))).toBeUndefined();
    expect(await withUser(app.db, bob, (tx) => updateAccountCurrency(tx, bob, account.id, "USD"))).toEqual({ ok: false, reason: "not_found" });
    const { rows } = await admin.query("SELECT COALESCE(SUM(amount_minor),0)::bigint AS t FROM transactions WHERE account_id=$1", [account.id]);
    expect(Number(rows[0].t)).toBe(9_000);
  });
});

describe("FLT-ACC-06 exclude an account from forecasts", () => {
  it("excluded balances leave the forecast totals and come back when included again", async () => {
    const carol = await seedUser(admin, `acc-carol-${Date.now()}@example.test`);
    const kept = await open(carol, 100_000, "Kept");
    const hidden = await open(carol, 40_000, "Hidden");
    const totals = () => withUser(app.db, carol, (tx) => forecastTotals(tx, carol));

    expect(await totals()).toEqual({ NGN: 140_000 });
    expect(await withUser(app.db, carol, (tx) => setIncludeInForecast(tx, carol, hidden.id, false))).toEqual({ ok: true });
    expect(await totals()).toEqual({ NGN: 100_000 });
    await withUser(app.db, carol, (tx) => setIncludeInForecast(tx, carol, hidden.id, true));
    expect(await totals()).toEqual({ NGN: 140_000 });
    expect(kept.includeInForecast).toBe(true);
  });

  it("keeps currencies separate and never leaks another user's accounts", async () => {
    const dave = await seedUser(admin, `acc-dave-${Date.now()}@example.test`);
    await open(dave, 10_000, "Naira");
    await withUser(app.db, dave, (tx) =>
      createAccountWithOpeningBalance(tx, dave, { name: "Dollars", type: "foreign", currency: "USD", openingBalanceMinor: 500, date: "2026-11-01" }),
    );
    expect(await withUser(app.db, dave, (tx) => forecastTotals(tx, dave))).toEqual({ NGN: 10_000, USD: 500 });
  });

  it("cannot change another user's account", async () => {
    const account = await open(alice, 1_000, "Not bob's");
    expect(await withUser(app.db, bob, (tx) => setIncludeInForecast(tx, bob, account.id, false))).toEqual({ ok: false, reason: "not_found" });
    const { rows } = await admin.query("SELECT include_in_forecast FROM accounts WHERE id = $1", [account.id]);
    expect(rows[0].include_in_forecast).toBe(true);
  });
});
