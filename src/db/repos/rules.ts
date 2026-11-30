import { and, eq, inArray, sql } from "drizzle-orm";
import { scheduleFromRRule, scheduleToRRule, type CalendarDate, type Schedule } from "@float/engine";
import type { Tx } from "@/db/client";
import { accounts, commitments, expenseRules, incomeSources, occurrences, transactions } from "@/db/schema";

// Income sources and expense rules (FLT-INC-01, FLT-EXP-01). Every function filters on the user id
// (barrier 1); row-level security repeats the check (barrier 2).

export type RuleType = "income" | "expense";
type IncomeRow = typeof incomeSources.$inferSelect;
type ExpenseRow = typeof expenseRules.$inferSelect;

/** The columns a schedule is stored in: RFC 5545 text plus the dates Postgres can index and check. */
export function scheduleColumns(schedule: Schedule): { rrule: string; startDate: CalendarDate; endDate: CalendarDate | null } {
  const rrule = scheduleToRRule(schedule);
  switch (schedule.kind) {
    case "once":
      return { rrule, startDate: schedule.date, endDate: null };
    case "custom":
      return { rrule, startDate: [...schedule.dates].sort()[0], endDate: null };
    default:
      return { rrule, startDate: schedule.start, endDate: schedule.end ?? null };
  }
}

// The schedule goes out as the typed object; user id, raw rrule and date columns stay server-side.
function toIncome(row: IncomeRow, currency: string, cursorKey?: string) {
  const { id, name, accountId, amountMinor, certainty, createdAt } = row;
  return { id, name, accountId, amountMinor, currency, certainty, schedule: scheduleFromRRule(row.rrule), createdAt, ...(cursorKey && { cursorKey }) };
}

function toExpense(row: ExpenseRow, currency: string, cursorKey?: string) {
  const { id, name, accountId, amountMinor, kind, category, paused, createdAt } = row;
  return { id, name, accountId, amountMinor, currency, kind, category, paused, schedule: scheduleFromRRule(row.rrule), createdAt, ...(cursorKey && { cursorKey }) };
}

export type IncomeDto = ReturnType<typeof toIncome>;
export type ExpenseDto = ReturnType<typeof toExpense>;

export interface IncomeValues {
  name: string;
  accountId: string;
  amountMinor: number;
  schedule: Schedule;
  certainty: IncomeRow["certainty"];
}

export interface ExpenseValues {
  name: string;
  accountId: string;
  amountMinor: number;
  schedule: Schedule;
  kind: ExpenseRow["kind"];
  category?: string | null;
  paused?: boolean;
}

/** The account's currency, or undefined when the caller doesn't own it. */
export async function accountCurrency(tx: Tx, userId: string, accountId: string): Promise<string | undefined> {
  const [row] = await tx.select({ currency: accounts.currency }).from(accounts).where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
  return row?.currency;
}

export async function getIncome(tx: Tx, userId: string, id: string) {
  const [row] = await tx
    .select({ rule: incomeSources, currency: accounts.currency })
    .from(incomeSources)
    .innerJoin(accounts, eq(accounts.id, incomeSources.accountId))
    .where(and(eq(incomeSources.id, id), eq(incomeSources.userId, userId)));
  return row && toIncome(row.rule, row.currency);
}

export async function getExpense(tx: Tx, userId: string, id: string) {
  const [row] = await tx
    .select({ rule: expenseRules, currency: accounts.currency })
    .from(expenseRules)
    .innerJoin(accounts, eq(accounts.id, expenseRules.accountId))
    .where(and(eq(expenseRules.id, id), eq(expenseRules.userId, userId)));
  return row && toExpense(row.rule, row.currency);
}

export async function createIncome(tx: Tx, userId: string, values: IncomeValues, currency: string) {
  const { schedule, ...rest } = values;
  const [row] = await tx.insert(incomeSources).values({ ...rest, ...scheduleColumns(schedule), userId }).returning();
  return toIncome(row, currency);
}

export async function createExpense(tx: Tx, userId: string, values: ExpenseValues, currency: string) {
  const { schedule, ...rest } = values;
  const [row] = await tx.insert(expenseRules).values({ ...rest, ...scheduleColumns(schedule), userId }).returning();
  return toExpense(row, currency);
}

export async function updateIncome(tx: Tx, userId: string, id: string, values: Partial<IncomeValues>, currency: string) {
  const { schedule, ...rest } = values;
  const [row] = await tx
    .update(incomeSources)
    .set({ ...rest, ...(schedule && scheduleColumns(schedule)) })
    .where(and(eq(incomeSources.id, id), eq(incomeSources.userId, userId)))
    .returning();
  return row && toIncome(row, currency);
}

export async function updateExpense(tx: Tx, userId: string, id: string, values: Partial<ExpenseValues>, currency: string) {
  const { schedule, ...rest } = values;
  const [row] = await tx
    .update(expenseRules)
    .set({ ...rest, ...(schedule && scheduleColumns(schedule)) })
    .where(and(eq(expenseRules.id, id), eq(expenseRules.userId, userId)))
    .returning();
  return row && toExpense(row, currency);
}

/**
 * Deletes a rule and its occurrence records. Money already received or paid stays as transactions,
 * unlinked from the occurrence; a commitment that paid an expense is unlinked, not deleted.
 */
export async function deleteRule(tx: Tx, userId: string, ruleType: RuleType, id: string): Promise<boolean> {
  const table = ruleType === "income" ? incomeSources : expenseRules;
  const owned = await tx.select({ id: table.id }).from(table).where(and(eq(table.id, id), eq(table.userId, userId)));
  if (!owned.length) return false;
  const ruleOccurrences = tx
    .select({ id: occurrences.id })
    .from(occurrences)
    .where(and(eq(occurrences.userId, userId), eq(occurrences.ruleType, ruleType), eq(occurrences.ruleId, id)));
  await tx.update(transactions).set({ occurrenceId: null }).where(and(eq(transactions.userId, userId), inArray(transactions.occurrenceId, ruleOccurrences)));
  await tx.delete(occurrences).where(and(eq(occurrences.userId, userId), eq(occurrences.ruleType, ruleType), eq(occurrences.ruleId, id)));
  if (ruleType === "expense") {
    await tx.update(commitments).set({ linkedExpenseRuleId: null }).where(and(eq(commitments.userId, userId), eq(commitments.linkedExpenseRuleId, id)));
  }
  await tx.delete(table).where(and(eq(table.id, id), eq(table.userId, userId)));
  return true;
}

type After = { createdAt: string; id: string } | undefined;

export async function listIncomePage(tx: Tx, userId: string, input: { limit: number; after?: After }) {
  const rows = await tx
    .select({ rule: incomeSources, currency: accounts.currency, cursorKey: sql<string>`${incomeSources.createdAt}::text` })
    .from(incomeSources)
    .innerJoin(accounts, eq(accounts.id, incomeSources.accountId))
    .where(
      and(
        eq(incomeSources.userId, userId),
        input.after ? sql`(${incomeSources.createdAt}, ${incomeSources.id}) > (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)` : undefined,
      ),
    )
    .orderBy(incomeSources.createdAt, incomeSources.id)
    .limit(input.limit + 1);
  return { items: rows.slice(0, input.limit).map((r) => toIncome(r.rule, r.currency, r.cursorKey)), hasMore: rows.length > input.limit };
}

export async function listExpensePage(tx: Tx, userId: string, input: { limit: number; after?: After }) {
  const rows = await tx
    .select({ rule: expenseRules, currency: accounts.currency, cursorKey: sql<string>`${expenseRules.createdAt}::text` })
    .from(expenseRules)
    .innerJoin(accounts, eq(accounts.id, expenseRules.accountId))
    .where(
      and(
        eq(expenseRules.userId, userId),
        input.after ? sql`(${expenseRules.createdAt}, ${expenseRules.id}) > (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)` : undefined,
      ),
    )
    .orderBy(expenseRules.createdAt, expenseRules.id)
    .limit(input.limit + 1);
  return { items: rows.slice(0, input.limit).map((r) => toExpense(r.rule, r.currency, r.cursorKey)), hasMore: rows.length > input.limit };
}
