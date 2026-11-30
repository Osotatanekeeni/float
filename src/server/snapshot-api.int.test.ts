import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeToSpend } from "@float/engine";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import type { Snapshot } from "@/lib/snapshot/types";
import { accountsApi } from "./accounts-api";
import { rulesApi } from "./rules-api";
import { snapshotApi } from "./snapshot-api";

const app = appDb(1);
const api = snapshotApi(app.db);
let admin: Pool;
let alice: string;
let bob: string;
let current: string;

let today: string;

const plusDays = (days: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const idOf = (res: { body: unknown }) => (res.body as { id: string }).id;

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `snap-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `snap-bob-${stamp}@example.test`);
  await admin.query("UPDATE users SET buffer_minor = 5000000, timezone = 'Africa/Lagos' WHERE id = $1", [alice]);
  today = (await admin.query("SELECT (now() at time zone 'Africa/Lagos')::date::text AS d")).rows[0].d;

  const accounts = accountsApi(app.db);
  current = idOf(await accounts.create(alice, { name: "Current", type: "bank", currency: "NGN", openingBalance: "500,000", date: today }));
  await accounts.create(alice, { name: "Dom", type: "foreign", currency: "USD", openingBalance: "100", date: today });
  const archived = idOf(await accounts.create(alice, { name: "Old", type: "bank", currency: "NGN", openingBalance: "1", date: today }));
  await admin.query("UPDATE accounts SET archived_at = now() WHERE id = $1", [archived]);
  await accounts.create(bob, { name: "Bob's", type: "bank", currency: "NGN", openingBalance: "999", date: today });

  // The worked example, shifted to today.
  const income = rulesApi(app.db, "income");
  const expenses = rulesApi(app.db, "expense");
  await income.create(alice, { name: "Freelance payment", accountId: current, amount: "150,000", certainty: "estimated", schedule: { kind: "once", date: plusDays(5) } });
  const salary = idOf(await income.create(alice, { name: "Salary", accountId: current, amount: "400,000", certainty: "confirmed", schedule: { kind: "once", date: plusDays(20) } }));
  const rent = idOf(await expenses.create(alice, { name: "Rent", accountId: current, amount: "200,000", kind: "bill", schedule: { kind: "once", date: plusDays(14) } }));
  for (const [name, amount, days] of [["Electricity", "20,000", 2], ["Subscription", "8,000", 10], ["Internet", "25,000", 15], ["Loan repayment", "30,000", 17]] as const) {
    await expenses.create(alice, { name, accountId: current, amount, kind: "bill", schedule: { kind: "once", date: plusDays(days) } });
  }

  const { rows: [c] } = await admin.query("INSERT INTO commitments (user_id, name, target_minor, linked_expense_rule_id) VALUES ($1, 'Rent', 20000000, $2) RETURNING id", [alice, rent]);
  await admin.query("INSERT INTO reservations (user_id, commitment_id, account_id, amount_minor) VALUES ($1, $2, $3, 25000000), ($1, $2, $3, -5000000)", [alice, c.id, current]);
  const { rows: [released] } = await admin.query("INSERT INTO commitments (user_id, name, target_minor, released_at) VALUES ($1, 'Old goal', 100, now()) RETURNING id", [alice]);
  await admin.query("INSERT INTO reservations (user_id, commitment_id, account_id, amount_minor) VALUES ($1, $2, $3, 100)", [alice, released.id, current]);

  await admin.query(
    `INSERT INTO fx_rates (user_id, from_currency, to_currency, rate, effective_date, source_note) VALUES
       ($1, 'USD', 'NGN', 1400, $2, 'older'), ($1, 'USD', 'NGN', 1500.5, $3, 'Bank app'), ($1, 'USD', 'NGN', 9999, $4, 'future')`,
    [alice, plusDays(-30), plusDays(-1), plusDays(3)],
  );
  await admin.query(
    "INSERT INTO occurrences (user_id, rule_type, rule_id, scheduled_date, status, actual_date) VALUES ($1, 'income', $2, $3, 'expected', null), ($1, 'income', $2, $4, 'late', $5)",
    [alice, salary, plusDays(-200), plusDays(20), plusDays(27)],
  );
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

describe("GET /api/snapshot", () => {
  it("returns everything the engine needs, for the caller only", async () => {
    const res = await api.get(alice);
    expect(res.status).toBe(200);
    const snap = res.body as Snapshot;
    expect(snap.today).toBe(today);
    expect(snap.settings).toEqual({ baseCurrency: "NGN", timezone: "Africa/Lagos", bufferMinor: 5_000_000, defaultMode: "cautious" });
    expect(snap.accounts.map((a) => [a.name, a.currency, a.balanceMinor])).toEqual([["Current", "NGN", 50_000_000], ["Dom", "USD", 10_000]]);
    expect(snap.incomes.map((i) => i.name)).toEqual(["Freelance payment", "Salary"]);
    expect(snap.incomes[1]).toMatchObject({ amountMinor: 40_000_000, certainty: "confirmed", schedule: { kind: "once", date: plusDays(20) }, trackedFrom: today });
    expect(snap.expenses).toHaveLength(5);
    expect(snap.expenses[0]).toMatchObject({ name: "Rent", kind: "bill", paused: false });
  });

  it("serves the latest rate on or before today, as exact text", async () => {
    const snap = (await api.get(alice)).body as Snapshot;
    expect(snap.rates).toEqual([{ from: "USD", to: "NGN", rate: "1500.50000000", effectiveDate: plusDays(-1), sourceNote: "Bank app" }]);
  });

  it("nets reservations per commitment and account, leaving out released commitments", async () => {
    const snap = (await api.get(alice)).body as Snapshot;
    expect(snap.commitments.map((c) => c.name)).toEqual(["Rent"]);
    expect(snap.reservations).toEqual([{ commitmentId: snap.commitments[0].id, accountId: current, amountMinor: 20_000_000 }]);
  });

  it("includes recent and late occurrence records, not ancient ones", async () => {
    const snap = (await api.get(alice)).body as Snapshot;
    expect(snap.occurrences).toEqual([
      { ruleType: "income", ruleId: snap.incomes[1].id, scheduledDate: plusDays(20), status: "late", actualDate: plusDays(27), overrideAmountMinor: null, overrideCertainty: null },
    ]);
  });

  it("maps onto the worked example: Safe-to-Spend ₦167,000 plus the USD account at its rate", async () => {
    const { input, missingRates } = toForecastInput((await api.get(alice)).body as Snapshot);
    expect(missingRates).toEqual([]);
    // USD 100 at 1,500.50 adds ₦150,050 to every day; the late salary leaves the lowest point alone.
    expect(safeToSpend(input).total.amountMinor).toBe(16_700_000 + 15_005_000);
  });

  it("another user sees none of it", async () => {
    const snap = (await api.get(bob)).body as Snapshot;
    expect(snap.accounts.map((a) => a.name)).toEqual(["Bob's"]);
    for (const list of [snap.incomes, snap.expenses, snap.rates, snap.occurrences, snap.commitments, snap.reservations]) expect(list).toEqual([]);
  });

  it("a user with nothing yet gets an empty snapshot, not an error", async () => {
    const empty = await seedUser(admin, `snap-empty-${Date.now()}@example.test`);
    const res = await api.get(empty);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ accounts: [], incomes: [], expenses: [], settings: { baseCurrency: "NGN" } });
  });
});
