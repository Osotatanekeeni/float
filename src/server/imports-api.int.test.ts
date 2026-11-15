import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminPool, appDb, seedUser } from "@/db/test/helpers";
import { accountsApi } from "./accounts-api";
import { importsApi } from "./imports-api";

const app = appDb(1);
const accounts = accountsApi(app.db);
const imports = importsApi(app.db);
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
  alice = await seedUser(admin, `imp-api-alice-${stamp}@example.test`);
  bob = await seedUser(admin, `imp-api-bob-${stamp}@example.test`);
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

const newAccount = async (userId: string, name: string) =>
  ((await accounts.create(userId, { name, type: "bank", currency: "NGN" })).body as { id: string }).id;

describe("preview", () => {
  it("detects the columns and reports rows with counts, without saving anything", async () => {
    const id = await newAccount(alice, "Preview");
    const res = await imports.preview(alice, id, { csv });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      counts: { new: 2, duplicate: 0, invalid: 0 },
      rows: [{ date: "2026-11-03", amountMinor: -1_250_000, status: "new" }, { date: "2026-11-04", amountMinor: 15_000_000, status: "new" }],
    });
    const { rows } = await admin.query("SELECT 1 FROM transactions WHERE account_id = $1", [id]);
    expect(rows).toHaveLength(0);
  });

  it("asks for a mapping when the columns cannot be detected", async () => {
    const id = await newAccount(alice, "Unmapped");
    const res = await imports.preview(alice, id, { csv: "Foo,Bar\na,b\n" });
    expect(res).toMatchObject({ status: 422, body: { code: "mapping_required", headers: ["Foo", "Bar"] } });
  });

  it("uses a mapping the user chooses", async () => {
    const id = await newAccount(alice, "Chosen");
    const res = await imports.preview(alice, id, {
      csv: "When,What,How much\n2026-11-02,Rent,-50000\n",
      mapping: { date: 0, description: 1, amount: { kind: "signed", column: 2 }, dateFormat: "YYYY-MM-DD" },
    });
    expect(res.body).toMatchObject({ counts: { new: 1 }, rows: [{ amountMinor: -5_000_000 }] });
  });

  it("rejects empty, ragged and oversized files with a clear code", async () => {
    const id = await newAccount(alice, "Bad files");
    expect(await imports.preview(alice, id, { csv: "" })).toMatchObject({ status: 422 });
    expect(await imports.preview(alice, id, { csv: "Date,Amount\n2026-11-01\n" })).toMatchObject({ status: 422, body: { code: "csv_unreadable" } });
    expect(await imports.preview(alice, id, { csv: "x".repeat(2_100_000) })).toMatchObject({ status: 422 });
  });
});

describe("commit", () => {
  it("imports the new rows, then flags them as duplicates and refuses the same file", async () => {
    const id = await newAccount(alice, "Commit");
    const first = await imports.commit(alice, id, { csv });
    expect(first).toMatchObject({ status: 201, body: { imported: 2, skipped: 0 } });

    const again = await imports.preview(alice, id, { csv: csv.replace("Shoprite", "Other shop") });
    expect(again.body).toMatchObject({ counts: { new: 1, duplicate: 1 } });
    expect(await imports.commit(alice, id, { csv })).toMatchObject({ status: 409, body: { code: "already_imported" } });
  });

  it("recomputes everything on the server: a client cannot add rows", async () => {
    const id = await newAccount(alice, "Server side");
    const res = await imports.commit(alice, id, { csv, rows: [{ date: "2026-01-01", amountMinor: 999_999_999, status: "new" }] });
    expect(res).toMatchObject({ status: 201, body: { imported: 2 } });
    const { rows } = await admin.query("SELECT COALESCE(SUM(amount_minor),0)::bigint AS t FROM transactions WHERE account_id = $1", [id]);
    expect(Number(rows[0].t)).toBe(13_750_000);
  });
});

describe("permission tests: another user's account", () => {
  it("answers 404 for preview and commit and writes nothing", async () => {
    const id = await newAccount(alice, "Alice's");
    expect((await imports.preview(bob, id, { csv })).status).toBe(404);
    expect((await imports.commit(bob, id, { csv })).status).toBe(404);
    const { rows } = await admin.query("SELECT 1 FROM transactions WHERE account_id = $1", [id]);
    expect(rows).toHaveLength(0);
  });
});
