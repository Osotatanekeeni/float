import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forecast } from "@float/engine";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";
import { toForecastInput } from "@/lib/snapshot/to-forecast-input";
import { accountsApi } from "./accounts-api";
import { commitmentsApi } from "./commitments-api";
import { rulesApi } from "./rules-api";
import { snapshotApi } from "./snapshot-api";

const app = appDb(1);
const api = commitmentsApi(app.db);
let admin: Pool;
let alice: string;
let bob: string;
let current: string;
let savings: string;
let bobsAccount: string;
const idOf = (res: { body: unknown }) => (res.body as { id: string }).id;
const money = async (userId: string) => {
  const f = forecast(toForecastInput((await snapshotApi(app.db).load(userId))!).input, "cautious");
  return { total: f.total.amountMinor, reserved: f.reserved.amountMinor, available: f.available.amountMinor };
};

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `com-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `com-bob-${stamp}@example.test`);
  const accounts = accountsApi(app.db);
  current = idOf(await accounts.create(alice, { name: "Current", type: "bank", currency: "NGN", openingBalance: "500,000" }));
  savings = idOf(await accounts.create(alice, { name: "Savings", type: "savings", currency: "NGN", openingBalance: "100,000" }));
  bobsAccount = idOf(await accounts.create(bob, { name: "Bob's", type: "bank", currency: "NGN", openingBalance: "1" }));
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

describe("reserving (FLT-COM-01)", () => {
  it("available drops by the reserved amount at once; total is unchanged", async () => {
    const before = await money(alice);
    const res = await api.create(alice, { name: "Rent", target: "600,000", targetDate: "2027-01-07", reserve: [{ accountId: current, amount: "200,000" }] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Rent", targetMinor: 60_000_000, reservedMinor: 20_000_000, holdings: [{ accountId: current, amountMinor: 20_000_000 }] });
    const after = await money(alice);
    expect(after.total).toBe(before.total);
    expect(after.available).toBe(before.available - 20_000_000);
  });

  it("reserves from more than one account", async () => {
    const res = await api.create(alice, { name: "School fees", target: "150,000", reserve: [{ accountId: current, amount: "50,000" }, { accountId: savings, amount: "100,000" }] });
    expect(res.body).toMatchObject({ reservedMinor: 15_000_000 });
  });

  it("allows reserving more than an account holds, and says so", async () => {
    const res = await api.create(alice, { name: "Car", target: "900,000", reserve: [{ accountId: savings, amount: "900,000" }] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ warnings: [{ accountId: savings, code: "over_reserved" }] });
  });

  it("links a commitment to an expense it pays", async () => {
    const rent = idOf(await rulesApi(app.db, "expense").create(alice, { name: "Rent bill", accountId: current, amount: "600,000", kind: "bill", schedule: { kind: "once", date: "2027-01-07" } }));
    const res = await api.create(alice, { name: "Rent linked", target: "600,000", linkedExpenseRuleId: rent });
    expect(res.body).toMatchObject({ linkedExpense: { id: rent, name: "Rent bill" } });
  });
});

describe("top up, reduce, release (FLT-COM-03)", () => {
  it("each change is a dated row, and reducing below zero is refused", async () => {
    const id = idOf(await api.create(alice, { name: "Holiday", target: "300,000", reserve: [{ accountId: current, amount: "100,000" }] }));
    expect((await api.change(alice, id, { accountId: current, amount: "50,000", direction: "top-up" })).body).toMatchObject({ reservedMinor: 15_000_000 });
    expect((await api.change(alice, id, { accountId: current, amount: "30,000", direction: "reduce" })).body).toMatchObject({ reservedMinor: 12_000_000 });
    expect((await api.change(alice, id, { accountId: current, amount: "500,000", direction: "reduce" })).status).toBe(422);
    const { rows } = await admin.query("SELECT amount_minor::int AS a, created_at IS NOT NULL AS dated FROM reservations WHERE commitment_id = $1 ORDER BY created_at", [id]);
    expect(rows).toEqual([{ a: 10_000_000, dated: true }, { a: 5_000_000, dated: true }, { a: -3_000_000, dated: true }]);
  });

  it("release frees the money and keeps the history", async () => {
    const id = idOf(await api.create(alice, { name: "Gadget", target: "80,000", reserve: [{ accountId: current, amount: "80,000" }] }));
    const before = await money(alice);
    expect((await api.release(alice, id)).status).toBe(200);
    expect((await money(alice)).available).toBe(before.available + 8_000_000);
    expect((await admin.query("SELECT released_at IS NOT NULL AS r FROM commitments WHERE id = $1", [id])).rows[0].r).toBe(true);
    expect((await api.list(alice)).body).not.toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ id })]) });
    expect((await api.change(alice, id, { accountId: current, amount: "1", direction: "top-up" })).status).toBe(404);
  });

  it("lists open commitments with what each account holds", async () => {
    const list = (await api.list(alice)).body as { items: { name: string; reservedMinor: number }[] };
    expect(list.items.map((c) => c.name)).toEqual(expect.arrayContaining(["Rent", "School fees", "Holiday"]));
    expect(list.items.find((c) => c.name === "Holiday")!.reservedMinor).toBe(12_000_000);
  });
});

describe("validation and permissions", () => {
  it("can't reserve from someone else's account, or link someone else's expense", async () => {
    expect((await api.create(alice, { name: "x", target: "1", reserve: [{ accountId: bobsAccount, amount: "1" }] })).status).toBe(422);
    const bobsBill = idOf(await rulesApi(app.db, "expense").create(bob, { name: "b", accountId: bobsAccount, amount: "1", kind: "bill", schedule: { kind: "once", date: "2027-01-01" } }));
    expect((await api.create(alice, { name: "x", target: "1", linkedExpenseRuleId: bobsBill })).status).toBe(422);
  });

  it("another user's commitment is not found and stays unchanged", async () => {
    const id = idOf(await api.create(alice, { name: "Private", target: "10", reserve: [{ accountId: current, amount: "10" }] }));
    expect((await api.change(bob, id, { accountId: bobsAccount, amount: "1", direction: "top-up" })).status).toBe(404);
    expect((await api.release(bob, id)).status).toBe(404);
    expect(((await api.list(bob)).body as { items: unknown[] }).items).toEqual([]);
    expect((await admin.query("SELECT released_at FROM commitments WHERE id = $1", [id])).rows[0].released_at).toBeNull();
  });

  it("a malformed id is not found, not a server error", async () => {
    expect((await api.change(alice, "not-a-uuid", { accountId: current, amount: "1", direction: "top-up" })).status).toBe(404);
    expect((await api.release(alice, "not-a-uuid")).status).toBe(404);
  });

  it("rejects a zero target and amounts in bad formats", async () => {
    expect((await api.create(alice, { name: "x", target: "0" })).status).toBe(422);
    expect((await api.create(alice, { name: "x", target: "1", reserve: [{ accountId: current, amount: "1.234" }] })).status).toBe(422);
  });
});
