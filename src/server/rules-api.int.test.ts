import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";
import { accountsApi } from "./accounts-api";
import { rulesApi } from "./rules-api";

const app = appDb(1);
const income = rulesApi(app.db, "income");
const expenses = rulesApi(app.db, "expense");
let admin: Pool;
let alice: string;
let bob: string;
let naira: string;
let dollars: string;
let bobsAccount: string;

const account = async (userId: string, name: string, currency: string) =>
  ((await accountsApi(app.db).create(userId, { name, type: "bank", currency, date: "2026-11-01" })).body as { id: string }).id;

const retainer = () => ({ name: "Retainer", accountId: naira, amount: "150,000", schedule: { kind: "monthly", start: "2026-11-01", day: 25 }, certainty: "confirmed" });
const rent = () => ({ name: "Rent", accountId: naira, amount: "200,000", kind: "bill", category: "Housing", schedule: { kind: "monthly", start: "2026-11-01", day: 31 } });
const idOf = (res: { body: unknown }) => (res.body as { id: string }).id;

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `rules-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `rules-bob-${stamp}@example.test`);
  naira = await account(alice, "Current", "NGN");
  dollars = await account(alice, "Dom", "USD");
  bobsAccount = await account(bob, "Bob's", "NGN");
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

describe("income sources (FLT-INC-01)", () => {
  it("creates a source and returns it with its schedule, currency and minor-unit amount", async () => {
    const res = await income.create(alice, retainer());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: "Retainer", accountId: naira, amountMinor: 15_000_000, currency: "NGN", certainty: "confirmed",
      schedule: { kind: "monthly", start: "2026-11-01", day: 25 },
    });
    const { rows } = await admin.query("SELECT rrule, start_date::text, end_date FROM income_sources WHERE id = $1", [idOf(res)]);
    expect(rows[0]).toEqual({ rrule: "DTSTART;VALUE=DATE:20261101\nRRULE:FREQ=MONTHLY;BYMONTHDAY=25", start_date: "2026-11-01", end_date: null });
  });

  it("stores the end date and the first custom date in their columns", async () => {
    const weekly = await income.create(alice, { ...retainer(), schedule: { kind: "weekly", start: "2026-11-06", end: "2027-01-29" } });
    const custom = await income.create(alice, { ...retainer(), schedule: { kind: "custom", dates: ["2026-12-20", "2026-11-10"] } });
    const { rows } = await admin.query("SELECT id, start_date::text, end_date::text FROM income_sources WHERE id = ANY($1) ORDER BY start_date", [[idOf(weekly), idOf(custom)]]);
    expect(rows.map((r) => [r.start_date, r.end_date])).toEqual([["2026-11-06", "2027-01-29"], ["2026-11-10", null]]);
    expect((custom.body as { schedule: unknown }).schedule).toEqual({ kind: "custom", dates: ["2026-11-10", "2026-12-20"] });
  });

  it("parses the amount in the account's currency", async () => {
    const res = await income.create(alice, { ...retainer(), accountId: dollars, amount: "1,200.50" });
    expect(res.body).toMatchObject({ amountMinor: 120_050, currency: "USD" });
    expect((await income.create(alice, { ...retainer(), amount: "1.234" })).body).toMatchObject({ fields: { amount: expect.any(String) } });
    expect((await income.create(alice, { ...retainer(), amount: "0" })).body).toMatchObject({ fields: { amount: expect.any(String) } });
  });

  it("answers 422 with field errors for invalid input", async () => {
    const res = await income.create(alice, { ...retainer(), name: "", schedule: { kind: "monthly", start: "2026-11-01", day: 40 } });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: "validation_failed", fields: { name: expect.any(String), schedule: expect.any(String) } });
  });

  it("lists only the caller's sources, newest last, with a cursor", async () => {
    const carol = await seedUser(admin, `rules-carol-${Date.now()}@example.test`);
    const carols = await account(carol, "Carol's", "NGN");
    for (const n of ["A", "B", "C"]) await income.create(carol, { ...retainer(), name: n, accountId: carols });
    const page1 = (await income.list(carol, { limit: 2 })).body as { items: { name: string }[]; nextCursor: string | null };
    expect(page1.items.map((i) => i.name)).toEqual(["A", "B"]);
    const page2 = (await income.list(carol, { limit: 2, cursor: page1.nextCursor })).body as { items: { name: string }[]; nextCursor: string | null };
    expect(page2).toMatchObject({ items: [{ name: "C" }], nextCursor: null });
    expect((await income.list(carol, { cursor: "garbage" })).status).toBe(422);
  });

  it("updates certainty, amount and schedule", async () => {
    const id = idOf(await income.create(alice, retainer()));
    const res = await income.patch(alice, id, { certainty: "estimated", amount: "160,000", schedule: { kind: "biweekly", start: "2026-11-06" } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ certainty: "estimated", amountMinor: 16_000_000, schedule: { kind: "biweekly", start: "2026-11-06" } });
  });

  it("needs a new amount to move a source to an account in another currency", async () => {
    const id = idOf(await income.create(alice, retainer()));
    expect((await income.patch(alice, id, { accountId: dollars })).body).toMatchObject({ code: "validation_failed", fields: { amount: expect.any(String) } });
    expect((await income.patch(alice, id, { accountId: dollars, amount: "100" })).body).toMatchObject({ accountId: dollars, amountMinor: 10_000, currency: "USD" });
  });

  it("deletes a source and its occurrence records, keeping received money as unlinked history", async () => {
    const id = idOf(await income.create(alice, retainer()));
    const { rows: [occ] } = await admin.query(
      "INSERT INTO occurrences (user_id, rule_type, rule_id, scheduled_date, status) VALUES ($1, 'income', $2, '2026-11-25', 'received') RETURNING id", [alice, id]);
    const { rows: [txn] } = await admin.query(
      "INSERT INTO transactions (user_id, account_id, date, amount_minor, kind, occurrence_id) VALUES ($1, $2, '2026-11-25', 15000000, 'income', $3) RETURNING id", [alice, naira, occ.id]);
    expect((await income.remove(alice, id)).status).toBe(204);
    expect((await admin.query("SELECT 1 FROM income_sources WHERE id = $1", [id])).rowCount).toBe(0);
    expect((await admin.query("SELECT 1 FROM occurrences WHERE rule_id = $1", [id])).rowCount).toBe(0);
    expect((await admin.query("SELECT occurrence_id FROM transactions WHERE id = $1", [txn.id])).rows).toEqual([{ occurrence_id: null }]);
  });
});

describe("expense rules (FLT-EXP-01, 03)", () => {
  it("creates each kind with amount, category, account and schedule", async () => {
    for (const kind of ["bill", "subscription", "debt", "variable", "planned", "one_time"]) {
      const res = await expenses.create(alice, { ...rent(), kind });
      expect(res.status, kind).toBe(201);
      expect(res.body).toMatchObject({ kind, category: "Housing", amountMinor: 20_000_000, paused: false, schedule: { kind: "monthly", day: 31 } });
    }
  });

  it("pauses and resumes", async () => {
    const id = idOf(await expenses.create(alice, rent()));
    expect((await expenses.patch(alice, id, { paused: true })).body).toMatchObject({ paused: true });
    expect((await expenses.patch(alice, id, { paused: false })).body).toMatchObject({ paused: false });
  });

  it("deleting an expense unlinks the commitment that paid it instead of deleting the commitment", async () => {
    const id = idOf(await expenses.create(alice, rent()));
    const { rows: [c] } = await admin.query(
      "INSERT INTO commitments (user_id, name, target_minor, linked_expense_rule_id) VALUES ($1, 'Rent', 20000000, $2) RETURNING id", [alice, id]);
    expect((await expenses.remove(alice, id)).status).toBe(204);
    expect((await admin.query("SELECT linked_expense_rule_id FROM commitments WHERE id = $1", [c.id])).rows).toEqual([{ linked_expense_rule_id: null }]);
  });
});

describe("permissions: another user's rows are invisible", () => {
  it("cannot create on someone else's account", async () => {
    const res = await income.create(alice, { ...retainer(), accountId: bobsAccount });
    expect(res).toMatchObject({ status: 422, body: { fields: { accountId: expect.any(String) } } });
    expect((await expenses.create(alice, { ...rent(), accountId: bobsAccount })).status).toBe(422);
  });

  it("cannot list, update or delete someone else's rules", async () => {
    const incomeId = idOf(await income.create(alice, retainer()));
    const expenseId = idOf(await expenses.create(alice, rent()));
    const bobsList = (await income.list(bob, {})).body as { items: { id: string }[] };
    expect(bobsList.items.some((i) => i.id === incomeId)).toBe(false);
    expect((await income.patch(bob, incomeId, { certainty: "uncertain" })).status).toBe(404);
    expect((await expenses.patch(bob, expenseId, { paused: true })).status).toBe(404);
    expect((await income.remove(bob, incomeId)).status).toBe(404);
    expect((await expenses.remove(bob, expenseId)).status).toBe(404);
    expect((await income.patch(alice, incomeId, { accountId: bobsAccount, amount: "1" })).status).toBe(422);
    expect((await admin.query("SELECT certainty FROM income_sources WHERE id = $1", [incomeId])).rows).toEqual([{ certainty: "confirmed" }]);
  });

  it("a malformed id is not found, not a server error", async () => {
    expect((await income.patch(alice, "not-a-uuid", { certainty: "uncertain" })).status).toBe(404);
    expect((await expenses.remove(alice, "not-a-uuid")).status).toBe(404);
  });

  it("an income id used on the expenses endpoint is not found", async () => {
    const incomeId = idOf(await income.create(alice, retainer()));
    expect((await expenses.patch(alice, incomeId, { paused: true })).status).toBe(404);
  });
});
