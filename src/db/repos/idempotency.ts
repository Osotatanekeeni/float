import { and, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { idempotencyKeys } from "@/db/schema";

export interface StoredResult {
  status: number;
  body: unknown;
}

export async function findResult(tx: Tx, userId: string, key: string): Promise<StoredResult | undefined> {
  const [row] = await tx.select({ response: idempotencyKeys.response }).from(idempotencyKeys).where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)));
  return row?.response as StoredResult | undefined;
}

export async function rememberResult(tx: Tx, userId: string, key: string, result: StoredResult) {
  await tx.insert(idempotencyKeys).values({ userId, key, response: result }).onConflictDoNothing();
}
