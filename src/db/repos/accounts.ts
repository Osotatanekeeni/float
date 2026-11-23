import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { balanceCorrection, money } from "@float/engine";
import type { Tx } from "@/db/client";
import { accounts, transactions } from "@/db/schema";

type NewAccount = Pick<typeof accounts.$inferInsert, "name" | "type" | "currency">;

// Every repository function takes the user id and filters on it (barrier 1); row-level security
// repeats the check in the database (barrier 2). Both must hold independently.

export async function createAccount(tx: Tx, userId: string, input: NewAccount) {
  const [row] = await tx.insert(accounts).values({ ...input, userId }).returning();
  return row;
}

/** FLT-ACC-01: the opening balance is stored as the account's first adjustment, never as a column. */
export async function createAccountWithOpeningBalance(
  tx: Tx,
  userId: string,
  input: NewAccount & { openingBalanceMinor: number; date: string },
) {
  const { openingBalanceMinor, date, ...account } = input;
  const created = await createAccount(tx, userId, account);
  if (openingBalanceMinor !== 0) {
    await tx.insert(transactions).values({
      userId,
      accountId: created.id,
      date,
      amountMinor: openingBalanceMinor,
      kind: "adjustment",
      description: "Opening balance",
    });
  }
  return created;
}

export async function getAccount(tx: Tx, userId: string, id: string) {
  const [row] = await tx.select().from(accounts).where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
  return row;
}

export async function listAccounts(tx: Tx, userId: string) {
  return tx.select().from(accounts).where(eq(accounts.userId, userId));
}

/** Newest first. Empty for an account the caller does not own. */
export async function listAccountTransactions(tx: Tx, userId: string, accountId: string, limit = 200) {
  return tx
    .select()
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.userId, userId)))
    .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
    .limit(limit);
}

/** FLT-ACC-02: the balance is always derived from the transactions, so it cannot drift. */
export async function accountBalance(tx: Tx, userId: string, accountId: string): Promise<number | undefined> {
  const account = await getAccount(tx, userId, accountId);
  if (!account) return undefined;
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${transactions.amountMinor}), 0)::text` })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.userId, userId)));
  return Number(row.total);
}

/** FLT-ACC-03: records the difference between the shown and the entered balance as an adjustment. */
export async function correctBalance(
  tx: Tx,
  userId: string,
  accountId: string,
  input: { enteredMinor: number; date: string },
) {
  const account = await getAccount(tx, userId, accountId);
  if (!account) return undefined;
  const current = (await accountBalance(tx, userId, accountId)) ?? 0;
  const adjustment = balanceCorrection(money(current, account.currency), money(input.enteredMinor, account.currency));
  if (adjustment.amountMinor !== 0) {
    await tx.insert(transactions).values({
      userId,
      accountId,
      date: input.date,
      amountMinor: adjustment.amountMinor,
      kind: "adjustment",
      description: "Balance correction",
    });
  }
  return { adjustmentMinor: adjustment.amountMinor };
}

/** Blocked once any transaction exists, because amounts are stored without a currency of their own. */
export async function updateAccountCurrency(
  tx: Tx,
  userId: string,
  accountId: string,
  currency: string,
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "has_transactions" }> {
  const account = await getAccount(tx, userId, accountId);
  if (!account) return { ok: false, reason: "not_found" };
  const [existing] = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.accountId, accountId), eq(transactions.userId, userId)))
    .limit(1);
  if (existing) return { ok: false, reason: "has_transactions" };
  await tx
    .update(accounts)
    .set({ currency: money(0, currency).currency })
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
  return { ok: true };
}

export async function setIncludeInForecast(
  tx: Tx,
  userId: string,
  accountId: string,
  include: boolean,
): Promise<{ ok: true } | { ok: false; reason: "not_found" }> {
  const updated = await tx
    .update(accounts)
    .set({ includeInForecast: include })
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .returning({ id: accounts.id });
  return updated.length ? { ok: true } : { ok: false, reason: "not_found" };
}

/** FLT-ACC-06: balances per currency of accounts that count towards forecasts and Safe-to-Spend. */
export async function forecastTotals(tx: Tx, userId: string): Promise<Record<string, number>> {
  const rows = await tx
    .select({ currency: accounts.currency, total: sql<string>`coalesce(sum(${transactions.amountMinor}), 0)::text` })
    .from(accounts)
    .leftJoin(transactions, and(eq(transactions.accountId, accounts.id), eq(transactions.userId, accounts.userId)))
    .where(and(eq(accounts.userId, userId), eq(accounts.includeInForecast, true), isNull(accounts.archivedAt)))
    .groupBy(accounts.currency);
  return Object.fromEntries(rows.map((r) => [r.currency, Number(r.total)]));
}

/** Keyset pagination on (created_at, id): stable even when accounts are added between pages. */
export async function listAccountsPage(tx: Tx, userId: string, input: { limit: number; after?: { createdAt: string; id: string } }) {
  const rows = await tx
    .select({
      account: accounts,
      total: sql<string>`coalesce(sum(${transactions.amountMinor}), 0)::text`,
      // Text keeps Postgres' microseconds; a JS Date would truncate to milliseconds and repeat rows across pages.
      cursorKey: sql<string>`${accounts.createdAt}::text`,
    })
    .from(accounts)
    .leftJoin(transactions, and(eq(transactions.accountId, accounts.id), eq(transactions.userId, accounts.userId)))
    .where(
      and(
        eq(accounts.userId, userId),
        input.after ? sql`(${accounts.createdAt}, ${accounts.id}) > (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)` : undefined,
      ),
    )
    .groupBy(accounts.id)
    .orderBy(accounts.createdAt, accounts.id)
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit).map((r) => ({ ...r.account, balanceMinor: Number(r.total), cursorKey: r.cursorKey }));
  return { items: page, hasMore: rows.length > input.limit };
}
