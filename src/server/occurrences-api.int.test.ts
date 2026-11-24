import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeToSpend, forecast } from "@float/engine";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import { accountsApi } from "./accounts-api";
import { occurrencesApi } from "./occurrences-api";
import { rulesApi } from "./rules-api";
import { snapshotApi } from "./snapshot-api";

const app = appDb(1);
const api = occurrencesApi(app.db);
let admin: Pool;
let alice: string;
let bob: string;
let current: string;
let today: string;
const idOf = (res: { body: unknown }) => (res.body as { id: string }).id;
const plusDays = (days: number) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const balance = async (accountId: string) =>
  Number((await admin.query("SELECT coalesce(sum(amount_minor), 0) AS b FROM transactions WHERE account_id = $1", [accountId])).rows[0].b);

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `occ-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `occ-bob-${stamp}@example.test`);
  today = (await admin.query("SELECT (now() at time zone 'Africa/Lagos')::date::text AS d")).rows[0].d;
  current = idOf(await accountsApi(app.db).create(alice, { name: "Current", type: "bank", currency: "NGN", openingBalance: "500,000", date: today }));
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

const income = (date: string, amount = "400,000") =>
  rulesApi(app.db, "income").create(alice, { name: "Salary", accountId: current, amount, certainty: "confirmed", schedule: { kind: "once", date } });
const expense = (date: string, amount = "20,000") =>
  rulesApi(app.db, "expense").create(alice, { name: "Electricity", accountId: current, amount, kind: "bill", schedule: { kind: "once", date } });

describe("received and paid create transactions (FLT-INC-04, FLT-EXP-02)", () => {
  it("received records the money on the rule's account, linked to the occurrence", async () => {
    const id = idOf(await income(plusDays(2)));
    const before = await balance(current);
    const res = await api.mark(alice, { ruleType: "income", ruleId: id, date: plusDays(2) }, { status: "received", amount: "380,000", date: today });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "received", actualAmountMinor: 38_000_000, actualDate: today });
    expect((await balance(current)) - before).toBe(38_000_000);
    const { rows } = await admin.query(
      "SELECT t.kind, t.description, o.status FROM transactions t JOIN occurrences o ON o.id = t.occurrence_id WHERE o.rule_id = $1", [id]);
    expect(rows).toEqual([{ kind: "income", description: "Salary", status: "received" }]);
  });

  it("paid defaults to the expected amount and today, and lowers the balance", async () => {
    const id = idOf(await expense(plusDays(1)));
    const before = await balance(current);
    const res = await api.mark(alice, { ruleType: "expense", ruleId: id, date: plusDays(1) }, { status: "paid" });
    expect(res.body).toMatchObject({ status: "paid", actualAmountMinor: 2_000_000, actualDate: today });
    expect((await balance(current)) - before).toBe(-2_000_000);
  });

  it("a paid or received occurrence leaves the forecast, so nothing is counted twice", async () => {
    const id = idOf(await expense(plusDays(3), "7,000"));
    const sts = async () => safeToSpend(toForecastInput((await snapshotApi(app.db).load(alice))!).input).total.amountMinor;
    const before = await sts();
    await api.mark(alice, { ruleType: "expense", ruleId: id, date: plusDays(3) }, { status: "paid" });
    expect(await sts()).toBe(before);
  });

  it("a settled occurrence can't be changed in place", async () => {
    const id = idOf(await expense(plusDays(4)));
    await api.mark(alice, { ruleType: "expense", ruleId: id, date: plusDays(4) }, { status: "paid" });
    expect((await api.mark(alice, { ruleType: "expense", ruleId: id, date: plusDays(4) }, { status: "skipped" })).status).toBe(409);
    expect((await api.mark(alice, { ruleType: "expense", ruleId: id, date: plusDays(4) }, { status: "paid" })).status).toBe(409);
  });
});

describe("paying from a reservation (FLT-COM-02)", () => {
  it("paying ₦200,000 rent from a ₦200,000 reservation leaves available unchanged", async () => {
    const rent = idOf(await rulesApi(app.db, "expense").create(alice, { name: "Rent", accountId: current, amount: "200,000", kind: "bill", schedule: { kind: "once", date: plusDays(5) } }));
    const { rows: [c] } = await admin.query("INSERT INTO commitments (user_id, name, target_minor, linked_expense_rule_id) VALUES ($1, 'Rent', 20000000, $2) RETURNING id", [alice, rent]);
    await admin.query("INSERT INTO reservations (user_id, commitment_id, account_id, amount_minor) VALUES ($1, $2, $3, 20000000)", [alice, c.id, current]);
    const available = async () => forecast(toForecastInput((await snapshotApi(app.db).load(alice))!).input, "cautious").available.amountMinor;
    const before = await available();
    await api.mark(alice, { ruleType: "expense", ruleId: rent, date: plusDays(5) }, { status: "paid" });
    expect(await available()).toBe(before);
    const { rows } = await admin.query("SELECT amount_minor::int FROM reservations WHERE commitment_id = $1 ORDER BY created_at", [c.id]);
    expect(rows.map((r) => r.amount_minor)).toEqual([20_000_000, -20_000_000]);
  });

  it("a bill bigger than its reservation uses the reservation up and no more", async () => {
    const rent = idOf(await rulesApi(app.db, "expense").create(alice, { name: "Big rent", accountId: current, amount: "300,000", kind: "bill", schedule: { kind: "once", date: plusDays(6) } }));
    const { rows: [c] } = await admin.query("INSERT INTO commitments (user_id, name, target_minor, linked_expense_rule_id) VALUES ($1, 'Big rent', 30000000, $2) RETURNING id", [alice, rent]);
    await admin.query("INSERT INTO reservations (user_id, commitment_id, account_id, amount_minor) VALUES ($1, $2, $3, 10000000)", [alice, c.id, current]);
    await api.mark(alice, { ruleType: "expense", ruleId: rent, date: plusDays(6) }, { status: "paid" });
    const { rows } = await admin.query("SELECT sum(amount_minor)::int AS left FROM reservations WHERE commitment_id = $1", [c.id]);
    expect(rows[0].left).toBe(0);
  });
});

describe("late, missed, skipped and overrides", () => {
  it("late moves the occurrence; missed and skipped close it; no money moves", async () => {
    const pay = idOf(await income(plusDays(7)));
    const bill = idOf(await expense(plusDays(7)));
    const before = await balance(current);
    expect((await api.mark(alice, { ruleType: "income", ruleId: pay, date: plusDays(7) }, { status: "late", newDate: plusDays(14) })).body).toMatchObject({ status: "late", actualDate: plusDays(14) });
    expect((await api.mark(alice, { ruleType: "income", ruleId: pay, date: plusDays(7) }, { status: "missed" })).body).toMatchObject({ status: "missed", actualDate: null });
    expect((await api.mark(alice, { ruleType: "expense", ruleId: bill, date: plusDays(7) }, { status: "skipped" })).body).toMatchObject({ status: "skipped" });
    expect(await balance(current)).toBe(before);
  });

  it("changing one occurrence's certainty leaves the source alone (FLT-INC-03)", async () => {
    const id = idOf(await income(plusDays(8)));
    const res = await api.mark(alice, { ruleType: "income", ruleId: id, date: plusDays(8) }, { status: "expected", certainty: "uncertain" });
    expect(res.body).toMatchObject({ status: "expected", overrideCertainty: "uncertain" });
    expect((await admin.query("SELECT certainty FROM income_sources WHERE id = $1", [id])).rows[0].certainty).toBe("confirmed");
  });

  it("rejects statuses that don't fit, dates the rule isn't due, and bad amounts", async () => {
    const pay = idOf(await income(plusDays(9)));
    const bill = idOf(await expense(plusDays(9)));
    expect((await api.mark(alice, { ruleType: "income", ruleId: pay, date: plusDays(9) }, { status: "paid" })).status).toBe(422);
    expect((await api.mark(alice, { ruleType: "expense", ruleId: bill, date: plusDays(9) }, { status: "received" })).status).toBe(422);
    expect((await api.mark(alice, { ruleType: "expense", ruleId: bill, date: plusDays(9) }, { status: "expected", certainty: "confirmed" })).status).toBe(422);
    expect((await api.mark(alice, { ruleType: "income", ruleId: pay, date: plusDays(10) }, { status: "missed" })).status).toBe(422);
    expect((await api.mark(alice, { ruleType: "income", ruleId: pay, date: plusDays(9) }, { status: "received", amount: "0" })).status).toBe(422);
  });
});

describe("permissions", () => {
  it("another user's rule is not found, and nothing is written", async () => {
    const id = idOf(await expense(plusDays(11)));
    const before = await balance(current);
    expect((await api.mark(bob, { ruleType: "expense", ruleId: id, date: plusDays(11) }, { status: "paid" })).status).toBe(404);
    expect((await api.mark(alice, { ruleType: "income", ruleId: id, date: plusDays(11) }, { status: "missed" })).status).toBe(404);
    expect(await balance(current)).toBe(before);
    expect((await admin.query("SELECT 1 FROM occurrences WHERE rule_id = $1", [id])).rowCount).toBe(0);
  });

});
