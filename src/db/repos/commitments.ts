import { and, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { commitments, reservations } from "@/db/schema";

export interface CommitmentDto {
  id: string;
  name: string;
  targetMinor: number;
  targetDate: string | null;
  linkedExpense: { id: string; name: string } | null;
  holdings: { accountId: string; accountName: string; currency: string; amountMinor: number }[];
  /** Held in base-currency accounts; foreign holdings are listed with their own currency. */
  reservedMinor: number;
}

/** Open commitments with what each account holds, in one statement. */
export async function listCommitments(tx: Tx, userId: string, onlyId?: string): Promise<CommitmentDto[]> {
  const result = await tx.execute<{ item: CommitmentDto }>(sql`
    select json_build_object(
      'id', c.id, 'name', c.name, 'targetMinor', c.target_minor, 'targetDate', c.target_date::text,
      'linkedExpense', case when e.id is null then null else json_build_object('id', e.id, 'name', e.name) end,
      'holdings', coalesce((
        select json_agg(json_build_object('accountId', h.account_id, 'accountName', a.name, 'currency', a.currency, 'amountMinor', h.total) order by a.created_at)
        from (select account_id, sum(amount_minor) as total from reservations where commitment_id = c.id and user_id = ${userId} group by account_id having sum(amount_minor) <> 0) h
        join accounts a on a.id = h.account_id), '[]'::json),
      'reservedMinor', coalesce((
        select sum(r.amount_minor) from reservations r join accounts a on a.id = r.account_id
        where r.commitment_id = c.id and r.user_id = ${userId} and a.currency = u.base_currency), 0)
    ) as item
    from commitments c
    join users u on u.id = c.user_id
    left join expense_rules e on e.id = c.linked_expense_rule_id and e.user_id = c.user_id
    where c.user_id = ${userId} and c.released_at is null ${onlyId ? sql`and c.id = ${onlyId}` : sql``}
    order by c.created_at, c.id
  `);
  return result.rows.map((r) => ({
    ...r.item,
    reservedMinor: Number(r.item.reservedMinor),
    holdings: r.item.holdings.map((h) => ({ ...h, amountMinor: Number(h.amountMinor) })),
  }));
}

export async function createCommitment(
  tx: Tx,
  userId: string,
  input: { name: string; targetMinor: number; targetDate?: string; linkedExpenseRuleId?: string; reserve: { accountId: string; amountMinor: number }[] },
) {
  const [row] = await tx
    .insert(commitments)
    .values({ userId, name: input.name, targetMinor: input.targetMinor, targetDate: input.targetDate ?? null, linkedExpenseRuleId: input.linkedExpenseRuleId ?? null })
    .returning({ id: commitments.id });
  if (input.reserve.length) {
    await tx.insert(reservations).values(input.reserve.map((r) => ({ userId, commitmentId: row.id, accountId: r.accountId, amountMinor: r.amountMinor })));
  }
  return row.id;
}

export async function isOpenCommitment(tx: Tx, userId: string, id: string): Promise<boolean> {
  const rows = await tx.select({ id: commitments.id }).from(commitments).where(and(eq(commitments.id, id), eq(commitments.userId, userId), isNull(commitments.releasedAt)));
  return rows.length > 0;
}

/** Net amount one account holds toward one commitment. */
export async function heldIn(tx: Tx, userId: string, commitmentId: string, accountId: string): Promise<number> {
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${reservations.amountMinor}), 0)::text` })
    .from(reservations)
    .where(and(eq(reservations.userId, userId), eq(reservations.commitmentId, commitmentId), eq(reservations.accountId, accountId)));
  return Number(row.total);
}

/** Each top-up or reduction is its own dated row (FLT-COM-03); nothing is edited. */
export async function addReservation(tx: Tx, userId: string, commitmentId: string, accountId: string, amountMinor: number) {
  await tx.insert(reservations).values({ userId, commitmentId, accountId, amountMinor });
}

export async function releaseCommitment(tx: Tx, userId: string, id: string): Promise<boolean> {
  const rows = await tx
    .update(commitments)
    .set({ releasedAt: sql`now()` })
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId), isNull(commitments.releasedAt)))
    .returning({ id: commitments.id });
  return rows.length > 0;
}

/** Accounts among `accountIds` whose reservations (all open commitments) now exceed their balance. */
export async function overReserved(tx: Tx, userId: string, accountIds: string[]): Promise<string[]> {
  if (!accountIds.length) return [];
  const result = await tx.execute<{ account_id: string }>(sql`
    select a.id as account_id from accounts a
    where a.user_id = ${userId} and a.id in (${sql.join(accountIds.map((id) => sql`${id}::uuid`), sql`, `)})
      and coalesce((select sum(t.amount_minor) from transactions t where t.account_id = a.id and t.user_id = ${userId}), 0)
        < coalesce((select sum(r.amount_minor) from reservations r join commitments c on c.id = r.commitment_id
                    where r.account_id = a.id and r.user_id = ${userId} and c.released_at is null), 0)
  `);
  return result.rows.map((r) => r.account_id);
}

/** What each account holds for open commitments (FLT-COM-04: reserved and available on every account). */
export async function reservedByAccount(tx: Tx, userId: string): Promise<Record<string, number>> {
  const rows = await tx
    .select({ accountId: reservations.accountId, total: sql<string>`sum(${reservations.amountMinor})::text` })
    .from(reservations)
    .innerJoin(commitments, and(eq(commitments.id, reservations.commitmentId), eq(commitments.userId, reservations.userId)))
    .where(and(eq(reservations.userId, userId), isNull(commitments.releasedAt)))
    .groupBy(reservations.accountId);
  return Object.fromEntries(rows.map((r) => [r.accountId, Number(r.total)]));
}
