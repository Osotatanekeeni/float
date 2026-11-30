import { and, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { imports, transactions } from "@/db/schema";
import { getAccount } from "@/db/repos/accounts";
import { fingerprint, type Mapping, type PreviewRow } from "@/lib/csv-import";

/** How many transactions the account already holds per fingerprint (empty for an account you don't own). */
export async function existingFingerprints(tx: Tx, userId: string, accountId: string): Promise<Map<string, number>> {
  const rows = await tx
    .select({ date: transactions.date, amountMinor: transactions.amountMinor, description: transactions.description })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.userId, userId)));
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = fingerprint(row.date, row.amountMinor, row.description ?? "");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** FLT-ACC-05: saves the rows the preview marked new; duplicates and invalid rows are skipped. */
export async function commitImport(
  tx: Tx,
  userId: string,
  accountId: string,
  input: { fileHash: string; mapping: Mapping; rows: readonly PreviewRow[] },
): Promise<{ ok: true; imported: number; skipped: number } | { ok: false; reason: "not_found" | "already_imported" }> {
  const account = await getAccount(tx, userId, accountId);
  if (!account) return { ok: false, reason: "not_found" };
  const [seen] = await tx
    .select({ id: imports.id })
    .from(imports)
    .where(and(eq(imports.accountId, accountId), eq(imports.userId, userId), eq(imports.fileHash, input.fileHash)));
  if (seen) return { ok: false, reason: "already_imported" };
  const fresh = input.rows.filter((r) => r.status === "new");
  const [record] = await tx
    .insert(imports)
    .values({ userId, accountId, fileHash: input.fileHash, rowCount: input.rows.length, mapping: input.mapping })
    .returning({ id: imports.id });
  if (fresh.length > 0) {
    await tx.insert(transactions).values(
      fresh.map((r) => ({
        userId,
        accountId,
        importId: record.id,
        date: r.date!,
        amountMinor: r.amountMinor!,
        kind: r.amountMinor! > 0 ? ("income" as const) : ("expense" as const),
        description: r.description,
        fingerprint: r.fingerprint,
      })),
    );
  }
  return { ok: true, imported: fresh.length, skipped: input.rows.length - fresh.length };
}
