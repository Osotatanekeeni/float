import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/db/client";
import { accountsApi } from "@/server/accounts-api";
import { rulesApi } from "@/server/rules-api";
import { snapshotApi } from "@/server/snapshot-api";
import { occurrencesApi } from "@/server/occurrences-api";
import { commitmentsApi } from "@/server/commitments-api";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";

// Every statement is a network round trip to Neon. A request that opens several transactions, or a
// transaction with a long prologue, turns into seconds of waiting (a create took 17s before this).
const app = appDb(1);
let admin: Pool;
let alice: string;
const sent: string[] = [];

beforeAll(async () => {
  admin = adminPool();
  alice = await seedUser(admin, `rt-alice-${Date.now()}@example.test`);
  const connect = app.pool.connect.bind(app.pool) as () => Promise<{ query: (...a: unknown[]) => unknown; __counted?: boolean }>;
  (app.pool as unknown as { connect: typeof connect }).connect = async () => {
    const client = await connect();
    if (!client.__counted) {
      const query = client.query.bind(client);
      client.query = (...args: unknown[]) => {
        const first = args[0];
        sent.push(typeof first === "string" ? first : (first as { text: string }).text);
        return query(...args);
      };
      client.__counted = true;
    }
    return client;
  };
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

const run = async (task: () => Promise<unknown>) => {
  sent.length = 0;
  await task();
  return { begins: sent.filter((q) => /^begin/i.test(q)).length, total: sent.length };
};

describe("round trips", () => {
  it("withUser sets the user and role in one statement: BEGIN, prologue, COMMIT", async () => {
    const { total } = await run(() => withUser(app.db, alice, async () => undefined));
    expect(total).toBe(3);
  });

  it("each API call uses exactly one transaction", async () => {
    const api = accountsApi(app.db);
    const created = await run(() => api.create(alice, { name: "RT", type: "bank", currency: "NGN", openingBalance: "100" }));
    expect(created.begins).toBe(1);

    const list = await api.list(alice, {});
    const id = (list.body as { items: { id: string }[] }).items[0].id;
    expect((await run(() => api.correct(alice, id, { balance: "50" }))).begins).toBe(1);
    expect((await run(() => api.patch(alice, id, { includeInForecast: false }))).begins).toBe(1);
    expect((await run(() => api.list(alice, {}))).begins).toBe(1);

    const other = (await api.create(alice, { name: "RT2", type: "bank", currency: "NGN" })).body as { id: string };
    expect((await run(() => api.transfer(alice, { fromAccountId: id, toAccountId: other.id, amount: "1" }))).begins).toBe(1);
  });

  it("each income and expense call uses exactly one transaction", async () => {
    const account = ((await accountsApi(app.db).create(alice, { name: "RT rules", type: "bank", currency: "NGN" })).body as { id: string }).id;
    for (const [type, body] of [
      ["income", { name: "Pay", accountId: account, amount: "10", certainty: "confirmed", schedule: { kind: "once", date: "2026-12-01" } }],
      ["expense", { name: "Bill", accountId: account, amount: "10", kind: "bill", schedule: { kind: "once", date: "2026-12-01" } }],
    ] as const) {
      const api = rulesApi(app.db, type);
      let id = "";
      expect((await run(async () => { id = ((await api.create(alice, body)).body as { id: string }).id; })).begins).toBe(1);
      expect((await run(() => api.list(alice, {}))).begins).toBe(1);
      expect((await run(() => api.patch(alice, id, { name: "Renamed" }))).begins).toBe(1);
      expect((await run(() => api.remove(alice, id))).begins).toBe(1);
    }
  });

  it("the snapshot is one statement inside one transaction", async () => {
    const { begins, total } = await run(() => snapshotApi(app.db).get(alice));
    expect(begins).toBe(1);
    expect(total).toBe(4); // BEGIN, prologue, the snapshot query, COMMIT
  });

  it("marking an occurrence paid, with its reservation, is one transaction", async () => {
    const account = ((await accountsApi(app.db).create(alice, { name: "RT occ", type: "bank", currency: "NGN" })).body as { id: string }).id;
    const rule = ((await rulesApi(app.db, "expense").create(alice, { name: "Bill", accountId: account, amount: "10", kind: "bill", schedule: { kind: "once", date: "2027-01-05" } })).body as { id: string }).id;
    const { begins } = await run(() => occurrencesApi(app.db).mark(alice, { ruleType: "expense", ruleId: rule, date: "2027-01-05" }, { status: "paid" }));
    expect(begins).toBe(1);
  });

  it("each commitment call uses exactly one transaction", async () => {
    const account = ((await accountsApi(app.db).create(alice, { name: "RT com", type: "bank", currency: "NGN" })).body as { id: string }).id;
    const api = commitmentsApi(app.db);
    let id = "";
    expect((await run(async () => { id = ((await api.create(alice, { name: "Rent", target: "10", reserve: [{ accountId: account, amount: "5" }] })).body as { id: string }).id; })).begins).toBe(1);
    expect((await run(() => api.change(alice, id, { accountId: account, amount: "1", direction: "top-up" }))).begins).toBe(1);
    expect((await run(() => api.list(alice))).begins).toBe(1);
    expect((await run(() => api.release(alice, id))).begins).toBe(1);
  });
});
