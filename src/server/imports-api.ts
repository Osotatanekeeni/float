import { createHash } from "node:crypto";
import type { Db, Tx } from "@/db/client";
import { withUser } from "@/db/client";
import { getAccount } from "@/db/repos/accounts";
import { commitImport, existingFingerprints } from "@/db/repos/imports";
import { buildPreview, detectMapping, parseCsv, type PreviewRow } from "@/lib/csv-import";
import { importInputSchema } from "@/lib/schemas/imports";
import type { ApiResult } from "@/server/accounts-api";

const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}): ApiResult => ({
  status,
  body: { code, message, ...extra },
});

type Prepared =
  | { ok: true; rows: PreviewRow[]; mapping: NonNullable<ReturnType<typeof detectMapping>>; fileHash: string }
  | { ok: false; result: ApiResult };

/** Parses, maps and checks the file against the account in the caller's transaction. */
async function prepare(tx: Tx, userId: string, accountId: string, input: unknown): Promise<Prepared | "not_found"> {
  const parsed = importInputSchema.safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Check the file";
    return { ok: false, result: fail(422, "validation_failed", message, { fields: { csv: message } }) };
  }
  const account = await getAccount(tx, userId, accountId);
  if (!account) return "not_found";

  const file = parseCsv(parsed.data.csv);
  if (!file.ok) {
    const message = file.reason === "empty" ? "The file has no rows to import" : "The file could not be read as a CSV";
    return { ok: false, result: fail(422, "csv_unreadable", message) };
  }
  const mapping = parsed.data.mapping ?? detectMapping(file.headers, file.rows);
  if (!mapping) {
    return { ok: false, result: fail(422, "mapping_required", "Tell Float which columns hold the date and amount", { headers: file.headers }) };
  }
  const rows = buildPreview(file.rows, mapping, account.currency, await existingFingerprints(tx, userId, accountId));
  return { ok: true, rows, mapping, fileHash: createHash("sha256").update(parsed.data.csv).digest("hex") };
}

const count = (rows: PreviewRow[], status: PreviewRow["status"]) => rows.filter((r) => r.status === status).length;

export function importsApi(db: Db) {
  return {
    async preview(userId: string, accountId: string, input: unknown): Promise<ApiResult> {
      return withUser(db, userId, async (tx) => {
        const prepared = await prepare(tx, userId, accountId, input);
        if (prepared === "not_found") return fail(404, "not_found", "Account not found");
        if (!prepared.ok) return prepared.result;
        const { rows, mapping } = prepared;
        return {
          status: 200,
          body: {
            mapping,
            counts: { new: count(rows, "new"), duplicate: count(rows, "duplicate"), invalid: count(rows, "invalid") },
            rows: rows.map((r) => ({ row: r.row, status: r.status, reason: r.reason, date: r.date, amountMinor: r.amountMinor, description: r.description })),
          },
        };
      });
    },

    async commit(userId: string, accountId: string, input: unknown): Promise<ApiResult> {
      return withUser(db, userId, async (tx) => {
        const prepared = await prepare(tx, userId, accountId, input);
        if (prepared === "not_found") return fail(404, "not_found", "Account not found");
        if (!prepared.ok) return prepared.result;
        const result = await commitImport(tx, userId, accountId, { fileHash: prepared.fileHash, mapping: prepared.mapping, rows: prepared.rows });
        if (!result.ok) {
          return result.reason === "already_imported"
            ? fail(409, "already_imported", "This file was already imported into this account")
            : fail(404, "not_found", "Account not found");
        }
        return { status: 201, body: { imported: result.imported, skipped: result.skipped } };
      });
    },
  };
}
