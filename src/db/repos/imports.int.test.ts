import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/db/client";
import { accountBalance, createAccountWithOpeningBalance, listAccountTransactions } from "@/db/repos/accounts";
import { commitImport, existingFingerprints } from "@/db/repos/imports";
import { buildPreview, detectMapping, parseCsv } from "@/lib/csv-import";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";

const app = appDb(1);
let admin: Pool;
let alice: string;
let bob: string;

const csv = `Date,Description,Debit,Credit
03/11/2026,Shoprite,12500,
04/11/2026,Client A,,150000
`;

beforeAll(async () => {
  admin = adminPool();
  const stamp = Date.now();
  alice = await seedUser(admin, `imp-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `imp-bob-${stamp}@example.test`);
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

const newAccount = (userId: string, name: string) =>
  withUser(app.db, userId, (tx) =>
    createAccountWithOpeningBalance(tx, userId, { name, type: "bank", currency: "NGN", openingBalanceMinor: 0, date: "2026-11-01" }),
  );

function preview(existing: Map<string, number>) {
  const parsed = parseCsv(csv);
  if (!parsed.ok) throw new Error("fixture");
  const mapping = detectMapping(parsed.headers, parsed.rows)!;
  return { mapping, rows: buildPreview(parsed.rows, mapping, "NGN", existing) };
}

describe("FLT-ACC-05 import", () => {
  it("skips duplicate rows when a different file overlaps existing transactions", async () => {
    const account = await newAccount(alice, "Overlap");
    const first = preview(new Map());
    await withUser(app.db, alice, (tx) => commitImport(tx, alice, account.id, { fileHash: "ov1", mapping: first.mapping, rows: first.rows.slice(0, 1) }));
    const { mapping, rows } = preview(await withUser(app.db, alice, (tx) => existingFingerprints(tx, alice, account.id)));
    const result = await withUser(app.db, alice, (tx) => commitImport(tx, alice, account.id, { fileHash: "ov2", mapping, rows }));
    expect(result).toEqual({ ok: true, imported: 1, skipped: 1 });
  });

  it("saves new rows as income and expenses and updates the balance", async () => {
    const account = await newAccount(alice, "Import");
    const { mapping, rows } = preview(await withUser(app.db, alice, (tx) => existingFingerprints(tx, alice, account.id)));
    const result = await withUser(app.db, alice, (tx) => commitImport(tx, alice, account.id, { fileHash: "h1", mapping, rows }));
    expect(result).toEqual({ ok: true, imported: 2, skipped: 0 });
    expect(await withUser(app.db, alice, (tx) => accountBalance(tx, alice, account.id))).toBe(13_750_000);
    const history = await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, account.id));
    expect(history.map((t) => [t.kind, t.amountMinor])).toEqual([["income", 15_000_000], ["expense", -1_250_000]]);
  });

  it("flags every row as a duplicate and refuses to record the same file twice", async () => {
    const account = await newAccount(alice, "Reimport");
    const run = async () => {
      const { mapping, rows } = preview(await withUser(app.db, alice, (tx) => existingFingerprints(tx, alice, account.id)));
      return { rows, result: await withUser(app.db, alice, (tx) => commitImport(tx, alice, account.id, { fileHash: "h2", mapping, rows })) };
    };
    await run();
    const second = await run();
    expect(second.rows.map((r) => r.status)).toEqual(["duplicate", "duplicate"]);
    expect(second.result).toEqual({ ok: false, reason: "already_imported" });
    expect(await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, account.id))).toHaveLength(2);
  });

  it("matches manually entered transactions too", async () => {
    const account = await newAccount(alice, "Manual");
    await admin.query(
      "INSERT INTO transactions (user_id, account_id, date, amount_minor, kind, description) VALUES ($1,$2,'2026-11-03',-1250000,'expense','SHOPRITE')",
      [alice, account.id],
    );
    const { rows } = preview(await withUser(app.db, alice, (tx) => existingFingerprints(tx, alice, account.id)));
    expect(rows.map((r) => r.status)).toEqual(["duplicate", "new"]);
  });

  it("never imports into, or reads fingerprints from, another user's account", async () => {
    const account = await newAccount(alice, "Alice only");
    const { mapping, rows } = preview(new Map());
    expect(await withUser(app.db, bob, (tx) => commitImport(tx, bob, account.id, { fileHash: "h3", mapping, rows }))).toEqual({ ok: false, reason: "not_found" });
    expect((await withUser(app.db, bob, (tx) => existingFingerprints(tx, bob, account.id))).size).toBe(0);
    expect(await withUser(app.db, alice, (tx) => listAccountTransactions(tx, alice, account.id))).toHaveLength(0);
  });
});
