import type { ZodType } from "zod";
import { withUser, type Db, type Tx } from "@/db/client";
import {
  accountCurrency,
  createExpense,
  createIncome,
  deleteRule,
  getExpense,
  getIncome,
  listExpensePage,
  listIncomePage,
  updateExpense,
  updateIncome,
  type RuleType,
} from "@/db/repos/rules";
import { findResult, rememberResult } from "@/db/repos/idempotency";
import { listQuerySchema } from "@/lib/schemas/accounts";
import { createExpenseSchema, createIncomeSchema, patchExpenseSchema, patchIncomeSchema } from "@/lib/schemas/rules";
import { decodeCursor, encodeCursor, fail, invalid, isUuid, parseBody, toPositiveMinor, type ApiResult } from "@/server/api-helpers";

type After = { createdAt: string; id: string } | undefined;
interface Dto {
  id: string;
  accountId: string;
  currency: string;
  cursorKey?: string;
}

/** What differs between income sources and expense rules; the endpoints are otherwise identical. */
interface RuleConfig<Create extends { amount: string; accountId: string }, Patch extends { amount?: string; accountId?: string }, Row extends Dto> {
  ruleType: RuleType;
  notFoundMessage: string;
  createSchema: ZodType<Create>;
  patchSchema: ZodType<Patch>;
  get(tx: Tx, userId: string, id: string): Promise<Row | undefined>;
  create(tx: Tx, userId: string, values: Omit<Create, "amount"> & { amountMinor: number }, currency: string): Promise<Row>;
  update(tx: Tx, userId: string, id: string, values: Omit<Patch, "amount"> & { amountMinor?: number }, currency: string): Promise<Row | undefined>;
  list(tx: Tx, userId: string, input: { limit: number; after: After }): Promise<{ items: Row[]; hasMore: boolean }>;
}

const notYourAccount = () => invalid({ accountId: "Choose one of your accounts" });

function ruleEndpoints<C extends { amount: string; accountId: string }, P extends { amount?: string; accountId?: string }, R extends Dto>(db: Db, config: RuleConfig<C, P, R>) {
  const notFound = () => fail(404, "not_found", config.notFoundMessage);

  return {
    async list(userId: string, query: unknown): Promise<ApiResult> {
      const q = parseBody(listQuerySchema, query);
      if (!q.ok) return q.result;
      const after = q.data.cursor ? decodeCursor(q.data.cursor) : undefined;
      if (q.data.cursor && !after) return invalid({ cursor: "Invalid cursor" });
      const page = await withUser(db, userId, (tx) => config.list(tx, userId, { limit: q.data.limit, after }));
      const last = page.items.at(-1);
      const nextCursor = page.hasMore && last?.cursorKey ? encodeCursor({ cursorKey: last.cursorKey, id: last.id }) : null;
      return { status: 200, body: { items: page.items.map((item) => ({ ...item, cursorKey: undefined })), nextCursor } };
    },

    /** With an idempotency key (a replayed offline write), a repeat returns the first result instead of writing again. */
    async create(userId: string, input: unknown, idempotencyKey?: string): Promise<ApiResult> {
      if (idempotencyKey !== undefined && !isUuid(idempotencyKey)) return invalid({ form: "Invalid idempotency key" });
      const p = parseBody(config.createSchema, input);
      if (!p.ok) return p.result;
      const { amount, ...values } = p.data;
      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        if (idempotencyKey) {
          const earlier = await findResult(tx, userId, idempotencyKey);
          if (earlier) return earlier;
        }
        const currency = await accountCurrency(tx, userId, values.accountId);
        if (!currency) return notYourAccount();
        const parsed = toPositiveMinor(amount, currency, "amount");
        if (!parsed.ok) return parsed.result;
        const result = { status: 201, body: await config.create(tx, userId, { ...values, amountMinor: parsed.minor }, currency) };
        if (idempotencyKey) await rememberResult(tx, userId, idempotencyKey, result);
        return result;
      });
    },

    async patch(userId: string, id: string, input: unknown): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const p = parseBody(config.patchSchema, input);
      if (!p.ok) return p.result;
      const { amount, ...values } = p.data;
      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        const existing = await config.get(tx, userId, id);
        if (!existing) return notFound();
        let currency = existing.currency;
        if (values.accountId !== undefined && values.accountId !== existing.accountId) {
          const target = await accountCurrency(tx, userId, values.accountId);
          if (!target) return notYourAccount();
          if (target !== currency && amount === undefined) return invalid({ amount: `Enter the amount in ${target}` });
          currency = target;
        }
        let amountMinor: number | undefined;
        if (amount !== undefined) {
          const parsed = toPositiveMinor(amount, currency, "amount");
          if (!parsed.ok) return parsed.result;
          amountMinor = parsed.minor;
        }
        const updated = await config.update(tx, userId, id, { ...values, ...(amountMinor !== undefined && { amountMinor }) }, currency);
        return updated ? { status: 200, body: updated } : notFound();
      });
    },

    async remove(userId: string, id: string): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const removed = await withUser(db, userId, (tx) => deleteRule(tx, userId, config.ruleType, id));
      return removed ? { status: 204, body: null } : notFound();
    },
  };
}

/**
 * /api/income and /api/expenses (FLT-INC-01, FLT-EXP-01, 03). Plain functions of (user, input) so
 * route handlers stay thin and tests hit real rows; each call is one transaction.
 */
export function rulesApi(db: Db, ruleType: RuleType) {
  return ruleType === "income"
    ? ruleEndpoints(db, {
        ruleType,
        notFoundMessage: "Income source not found",
        createSchema: createIncomeSchema,
        patchSchema: patchIncomeSchema,
        get: getIncome,
        create: createIncome,
        update: updateIncome,
        list: listIncomePage,
      })
    : ruleEndpoints(db, {
        ruleType,
        notFoundMessage: "Expense not found",
        createSchema: createExpenseSchema,
        patchSchema: patchExpenseSchema,
        get: getExpense,
        create: createExpense,
        update: updateExpense,
        list: listExpensePage,
      });
}
