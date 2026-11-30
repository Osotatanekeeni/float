import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";
import { accountsApi } from "./accounts-api";

const app = appDb(1);
const api = accountsApi(app.db);
let admin: Pool;
let alice: string;
let bob: string;

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `api-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `api-bob-${stamp}@example.test`);
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

const create = (userId: string, body: unknown) => api.create(userId, body);

describe("create", () => {
  it("creates an account with its opening balance and returns the balance", async () => {
    const res = await create(alice, { name: "Current", type: "bank", currency: "NGN", openingBalance: "415,000", date: "2026-11-01" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Current", currency: "NGN", balanceMinor: 41_500_000, includeInForecast: true });
  });

  it("answers 422 with field errors for invalid input", async () => {
    const res = await create(alice, { name: "", type: "bank", currency: "XYZ" });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: "validation_failed", fields: { name: expect.any(String), currency: expect.any(String) } });
  });

  it("answers 422 on an opening balance with too many decimals", async () => {
    const res = await create(alice, { name: "x", type: "bank", currency: "NGN", openingBalance: "1.234" });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ fields: { openingBalance: expect.any(String) } });
  });
});

describe("list (cursor pagination)", () => {
  it("pages through only the caller's accounts", async () => {
    const carol = await seedUser(admin, `api-carol-${Date.now()}@example.test`);
    for (const name of ["A", "B", "C"]) await create(carol, { name, type: "bank", currency: "NGN", openingBalance: "10", date: "2026-11-01" });
    await create(bob, { name: "Bob's", type: "bank", currency: "NGN" });

    const first = await api.list(carol, { limit: 2 });
    expect(first.status).toBe(200);
    const page1 = first.body as { items: { name: string }[]; nextCursor: string | null };
    expect(page1.items.map((a) => a.name)).toEqual(["A", "B"]);
    expect(page1.nextCursor).not.toBeNull();

    const second = (await api.list(carol, { limit: 2, cursor: page1.nextCursor! })).body as { items: { name: string }[]; nextCursor: string | null };
    expect(second.items.map((a) => a.name)).toEqual(["C"]);
    expect(second.nextCursor).toBeNull();
  });

  it("rejects a malformed cursor and an out-of-range limit", async () => {
    expect((await api.list(alice, { cursor: "garbage" })).status).toBe(422);
    expect((await api.list(alice, { limit: 1000 })).status).toBe(422);
  });
});

describe("correction, forecast flag and transfer", () => {
  it("corrects a balance with a recorded adjustment", async () => {
    const acc = (await create(alice, { name: "Fix", type: "bank", currency: "NGN", openingBalance: "415,000", date: "2026-11-01" })).body as { id: string };
    const res = await api.correct(alice, acc.id, { balance: "412,300", date: "2026-11-02" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ adjustmentMinor: -270_000, balanceMinor: 41_230_000 });
  });

  it("toggles the forecast flag", async () => {
    const acc = (await create(alice, { name: "Flag", type: "bank", currency: "NGN" })).body as { id: string };
    const res = await api.patch(alice, acc.id, { includeInForecast: false });
    expect(res).toMatchObject({ status: 200, body: { includeInForecast: false } });
  });

  it("transfers between accounts and reports an unknown rate as 422", async () => {
    const a = (await create(alice, { name: "T1", type: "bank", currency: "USD", openingBalance: "100", date: "2026-11-01" })).body as { id: string };
    const b = (await create(alice, { name: "T2", type: "bank", currency: "NGN" })).body as { id: string };
    const missing = await api.transfer(alice, { fromAccountId: a.id, toAccountId: b.id, amount: "10" });
    expect(missing).toMatchObject({ status: 422, body: { code: "rate_required" } });
    const ok = await api.transfer(alice, { fromAccountId: a.id, toAccountId: b.id, amount: "10", rate: { value: "1500", effectiveDate: "2026-11-04" } });
    expect(ok).toMatchObject({ status: 201, body: { sentMinor: 1_000, receivedMinor: 1_500_000 } });
  });
});

describe("permission tests: another user's account", () => {
  it("answers 404 for correction, patch and transfer, and changes nothing", async () => {
    const acc = (await create(alice, { name: "Private", type: "bank", currency: "NGN", openingBalance: "50", date: "2026-11-01" })).body as { id: string };
    const mine = (await create(bob, { name: "Mine", type: "bank", currency: "NGN", openingBalance: "50", date: "2026-11-01" })).body as { id: string };
    expect((await api.correct(bob, acc.id, { balance: "0" })).status).toBe(404);
    expect((await api.patch(bob, acc.id, { includeInForecast: false })).status).toBe(404);
    expect((await api.transfer(bob, { fromAccountId: acc.id, toAccountId: mine.id, amount: "1" })).status).toBe(404);
    expect((await api.transfer(bob, { fromAccountId: mine.id, toAccountId: acc.id, amount: "1" })).status).toBe(404);
    const { rows } = await admin.query("SELECT include_in_forecast, (SELECT SUM(amount_minor) FROM transactions WHERE account_id = $1)::bigint AS t FROM accounts WHERE id = $1", [acc.id]);
    expect(rows[0].include_in_forecast).toBe(true);
    expect(Number(rows[0].t)).toBe(5_000);
  });

  it("never lists another user's accounts", async () => {
    const res = await api.list(bob, {});
    const names = (res.body as { items: { name: string }[] }).items.map((a) => a.name);
    expect(names).not.toContain("Private");
  });
});
