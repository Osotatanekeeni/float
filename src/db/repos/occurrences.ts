import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { commitments, occurrences, reservations, transactions } from "@/db/schema";

type Status = typeof occurrences.$inferInsert.status;

export async function getOccurrence(tx: Tx, userId: string, ruleType: "income" | "expense", ruleId: string, scheduledDate: string) {
  const [row] = await tx
    .select()
    .from(occurrences)
    .where(and(eq(occurrences.userId, userId), eq(occurrences.ruleType, ruleType), eq(occurrences.ruleId, ruleId), eq(occurrences.scheduledDate, scheduledDate)));
  return row;
}

/** Creates the occurrence record on first use (records are lazy, PRD 5) or updates it. */
export async function saveOccurrence(
  tx: Tx,
  userId: string,
  key: { ruleType: "income" | "expense"; ruleId: string; scheduledDate: string },
  values: { status: Status; actualDate?: string | null; actualAmountMinor?: number | null; overrideAmountMinor?: number | null; overrideCertainty?: "confirmed" | "estimated" | "uncertain" | null },
) {
  const [row] = await tx
    .insert(occurrences)
    .values({ userId, ...key, ...values })
    .onConflictDoUpdate({ target: [occurrences.ruleType, occurrences.ruleId, occurrences.scheduledDate], set: values, setWhere: eq(occurrences.userId, userId) })
    .returning();
  return row;
}

export async function recordSettlement(
  tx: Tx,
  userId: string,
  input: { accountId: string; occurrenceId: string; date: string; amountMinor: number; kind: "income" | "expense"; description: string; category?: string | null },
) {
  await tx.insert(transactions).values({
    userId,
    accountId: input.accountId,
    occurrenceId: input.occurrenceId,
    date: input.date,
    amountMinor: input.kind === "income" ? input.amountMinor : -input.amountMinor,
    kind: input.kind,
    description: input.description,
    category: input.category ?? null,
  });
}

/**
 * Paying an expense linked to a commitment consumes its reservation (FLT-COM-02), as negative
 * reservation rows: the paying account first, then the others. Never more than the bill or than is held.
 */
export async function consumeReservations(tx: Tx, userId: string, expenseRuleId: string, payingAccountId: string, amountMinor: number) {
  const held = await tx
    .select({ commitmentId: reservations.commitmentId, accountId: reservations.accountId, total: sql<string>`sum(${reservations.amountMinor})::text` })
    .from(reservations)
    .innerJoin(commitments, and(eq(commitments.id, reservations.commitmentId), eq(commitments.userId, reservations.userId)))
    .where(and(eq(reservations.userId, userId), eq(commitments.linkedExpenseRuleId, expenseRuleId), sql`${commitments.releasedAt} is null`))
    .groupBy(reservations.commitmentId, reservations.accountId);
  const ordered = held
    .map((h) => ({ ...h, total: Number(h.total) }))
    .filter((h) => h.total > 0)
    .sort((a, b) => Number(b.accountId === payingAccountId) - Number(a.accountId === payingAccountId));
  let left = amountMinor;
  for (const h of ordered) {
    if (left <= 0) break;
    const take = Math.min(left, h.total);
    await tx.insert(reservations).values({ userId, commitmentId: h.commitmentId, accountId: h.accountId, amountMinor: -take });
    left -= take;
  }
  return amountMinor - left;
}
