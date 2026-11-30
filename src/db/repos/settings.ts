import { and, desc, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { fxRates, users } from "@/db/schema";

export async function updateSettings(tx: Tx, userId: string, values: { bufferMinor?: number; defaultMode?: "cautious" | "expected" | "optimistic"; timezone?: string }) {
  const [row] = await tx
    .update(users)
    .set(values)
    .where(eq(users.id, userId))
    .returning({ baseCurrency: users.baseCurrency, bufferMinor: users.bufferMinor, defaultMode: users.defaultMode, timezone: users.timezone });
  return row;
}

/** Every rate the user has entered, newest first; the forecast uses the latest on or before today. */
export async function listRates(tx: Tx, userId: string) {
  return tx
    .select({ id: fxRates.id, from: fxRates.fromCurrency, to: fxRates.toCurrency, rate: fxRates.rate, effectiveDate: fxRates.effectiveDate, sourceNote: fxRates.sourceNote, createdAt: fxRates.createdAt })
    .from(fxRates)
    .where(eq(fxRates.userId, userId))
    .orderBy(desc(fxRates.effectiveDate), desc(fxRates.createdAt))
    .limit(200);
}

export async function createRate(tx: Tx, userId: string, input: { from: string; to: string; rate: string; effectiveDate: string; sourceNote?: string }) {
  const [row] = await tx
    .insert(fxRates)
    .values({ userId, fromCurrency: input.from, toCurrency: input.to, rate: input.rate, effectiveDate: input.effectiveDate, sourceNote: input.sourceNote ?? null })
    .returning({ id: fxRates.id });
  return row.id;
}

export async function deleteRate(tx: Tx, userId: string, id: string) {
  const rows = await tx.delete(fxRates).where(and(eq(fxRates.id, id), eq(fxRates.userId, userId))).returning({ id: fxRates.id });
  return rows.length > 0;
}
