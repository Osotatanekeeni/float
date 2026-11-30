import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedTolu } from "../../../scripts/seed.mjs";
import { withUser } from "@/db/client";
import { accountBalance, forecastTotals, listAccounts, listAccountsPage } from "@/db/repos/accounts";
import { adminPool, appDb } from "@/db/test/helpers";
import { buildToluSeed } from "./tolu";
import { applyScenario, calendarDate, forecast, safeToSpend } from "@float/engine";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import { snapshotApi } from "@/server/snapshot-api";

const today = "2026-11-15";
const app = appDb(1);
let admin: Pool;

beforeAll(() => {
  admin = adminPool();
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

describe("seedTolu", () => {
  it("creates a fully populated profile that the app can read as Tolu", async () => {
    const result = await seedTolu(admin, today, { reset: true });
    expect(result.status).toBe("seeded");
    expect(result.accounts).toBe(3);

    const accounts = await withUser(app.db, result.userId, (tx) => listAccounts(tx, result.userId));
    expect(accounts.map((a) => a.name).sort()).toEqual(["Current account", "Domiciliary (USD)", "Savings"]);
    const expected = buildToluSeed(today).accounts[0].transactions.reduce((s, t) => s + t.amountMinor, 0);
    const current = accounts.find((a) => a.name === "Current account")!;
    expect(await withUser(app.db, result.userId, (tx) => accountBalance(tx, result.userId, current.id))).toBe(expected);
    expect(Object.keys(await withUser(app.db, result.userId, (tx) => forecastTotals(tx, result.userId))).sort()).toEqual(["NGN", "USD"]);
  });

  it("lists the accounts in a stable order: current, savings, domiciliary", async () => {
    const { userId } = await seedTolu(admin, today, { reset: true });
    const page = await withUser(app.db, userId, (tx) => listAccountsPage(tx, userId, { limit: 10 }));
    expect(page.items.map((a) => a.name)).toEqual(["Current account", "Savings", "Domiciliary (USD)"]);
  });

  it("is idempotent: running it again changes nothing", async () => {
    const first = await seedTolu(admin, today);
    const second = await seedTolu(admin, today);
    expect(second.status).toBe("already_seeded");
    expect(second.transactions).toBe(first.transactions);
  });

  it("links the transfer legs through one transfer group", async () => {
    const { userId } = await seedTolu(admin, today);
    const { rows } = await admin.query(
      "SELECT transfer_group_id, count(*)::int AS legs, sum(amount_minor)::bigint AS net FROM transactions WHERE user_id = $1 AND transfer_group_id IS NOT NULL GROUP BY 1",
      [userId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].legs).toBe(2);
    expect(Number(rows[0].net)).toBe(0);
  });
});

describe("seedTolu: the plan behind the home screen", () => {
  it("gives a complete snapshot: forecast, late payment, reservation and Safe-to-Spend, with no missing rate", async () => {
    const { userId } = await seedTolu(admin, today, { reset: true });
    const snap = await snapshotApi(app.db).load(userId);
    expect(snap).toBeDefined();
    expect(snap!.incomes).toHaveLength(4);
    expect(snap!.expenses).toHaveLength(8);
    expect(snap!.reservations).toHaveLength(1);
    expect(snap!.rates).toHaveLength(1);
    const { input, missingRates } = toForecastInput(snap!);
    expect(missingRates).toEqual([]);
    const f = forecast(input, "expected");
    expect(f.entries.some((e) => e.status === "late")).toBe(true);
    expect(f.entries.find((e) => e.name === "Rent renewal")!.fromReservation.amountMinor).toBe(25_000_000);
    expect(safeToSpend(input).total.amountMinor).toBeGreaterThan(0);
  });

  it("re-seeding with --reset rebuilds the plan instead of failing on its foreign keys", async () => {
    await seedTolu(admin, today, { reset: true });
    const { userId } = await seedTolu(admin, today, { reset: true });
    const { rows } = await admin.query("SELECT (SELECT count(*) FROM income_sources WHERE user_id = $1)::int AS i, (SELECT count(*) FROM scenarios WHERE user_id = $1)::int AS s", [userId]);
    expect(rows[0]).toEqual({ i: 4, s: 2 });
  });

  it("saved scenarios refer to real rules and accounts, so none of their changes is stale", async () => {
    const { userId } = await seedTolu(admin, today, { reset: true });
    const { rows } = await admin.query("SELECT name, changes FROM scenarios WHERE user_id = $1 ORDER BY name", [userId]);
    const { input } = toForecastInput((await snapshotApi(app.db).load(userId))!);
    for (const row of rows) {
      const changes = row.changes.map((c: Record<string, unknown>) => ({ ...c, ...(c.date ? { date: calendarDate(String(c.date)) } : {}) }));
      expect(applyScenario(input, changes).stale, row.name).toEqual([]);
    }
  });
});
