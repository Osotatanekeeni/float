import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import {
  accounts,
  aiOutputs,
  alerts,
  commitments,
  expenseRules,
  fxRates,
  imports,
  incomeSources,
  occurrences,
  reservations,
  scenarios,
  transactions,
  users,
} from "@/db/schema";

/** Everything the user owns, for export (PRD: data export). Read in one transaction. */
export async function exportUserData(tx: Tx, userId: string) {
  const [profile] = await tx
    .select({ email: users.email, name: users.name, baseCurrency: users.baseCurrency, timezone: users.timezone, bufferMinor: users.bufferMinor, defaultMode: users.defaultMode, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  // The owner's id is the same on every row and means nothing outside Float, so it is left out.
  const strip = <T extends { userId?: string }>(rows: T[]) =>
    rows.map((row) => {
      const copy: Partial<T> = { ...row };
      delete copy.userId;
      return copy;
    });
  return {
    exportedAt: new Date().toISOString(),
    format: "float-export-v1",
    note: "Amounts are integer minor units (kobo, cents) in the currency of their account.",
    profile,
    accounts: strip(await tx.select().from(accounts).where(eq(accounts.userId, userId))),
    transactions: strip(await tx.select().from(transactions).where(eq(transactions.userId, userId))),
    imports: strip(await tx.select().from(imports).where(eq(imports.userId, userId))),
    exchangeRates: strip(await tx.select().from(fxRates).where(eq(fxRates.userId, userId))),
    incomeSources: strip(await tx.select().from(incomeSources).where(eq(incomeSources.userId, userId))),
    expenseRules: strip(await tx.select().from(expenseRules).where(eq(expenseRules.userId, userId))),
    occurrences: strip(await tx.select().from(occurrences).where(eq(occurrences.userId, userId))),
    commitments: strip(await tx.select().from(commitments).where(eq(commitments.userId, userId))),
    reservations: strip(await tx.select().from(reservations).where(eq(reservations.userId, userId))),
    scenarios: strip(await tx.select().from(scenarios).where(eq(scenarios.userId, userId))),
    alerts: strip(await tx.select().from(alerts).where(eq(alerts.userId, userId))),
    aiOutputs: strip(await tx.select().from(aiOutputs).where(eq(aiOutputs.userId, userId))),
  };
}

/** Deletes the user; every owned row and session goes with it through ON DELETE CASCADE. */
export async function deleteUser(tx: Tx, userId: string): Promise<boolean> {
  const rows = await tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
  return rows.length > 0;
}
