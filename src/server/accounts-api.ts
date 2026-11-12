import type { Db } from "@/db/client";
import { withUser } from "@/db/client";
import {
  accountBalance,
  correctBalance,
  createAccountWithOpeningBalance,
  getAccount,
  listAccountsPage,
  setIncludeInForecast,
} from "@/db/repos/accounts";
import { createTransfer } from "@/db/repos/transfers";
import { todayIn, parseMajor } from "@float/engine";
import {
  correctionSchema,
  createAccountSchema,
  listQuerySchema,
  patchAccountSchema,
  transferSchema,
} from "@/lib/schemas/accounts";
import { getProfile } from "@/server/users";
import type { ZodType } from "zod";

export interface ApiResult {
  status: number;
  body: unknown;
}

const fail = (status: number, code: string, message: string, fields?: Record<string, string>): ApiResult => ({
  status,
  body: { code, message, ...(fields && { fields }) },
});

function parseBody<T>(schema: ZodType<T>, input: unknown): { ok: true; data: T } | { ok: false; result: ApiResult } {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  return { ok: false, result: fail(422, "validation_failed", "Check the highlighted fields", fields) };
}

function toMinor(value: string, currency: string, field: string): { ok: true; minor: number } | { ok: false; result: ApiResult } {
  try {
    return { ok: true, minor: parseMajor(value, currency).amountMinor };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Enter a valid amount";
    return { ok: false, result: fail(422, "validation_failed", "Check the highlighted fields", { [field]: message }) };
  }
}

const encodeCursor = (a: { cursorKey: string; id: string }) =>
  Buffer.from(JSON.stringify({ c: a.cursorKey, id: a.id })).toString("base64url");

function decodeCursor(cursor: string): { createdAt: string; id: string } | undefined {
  try {
    const { c, id } = JSON.parse(Buffer.from(cursor, "base64url").toString());
    return typeof c === "string" && /^\d{4}-\d{2}-\d{2} [\d:.]+(\+|-)\d{2}(:\d{2})?$/.test(c) && /^[0-9a-f-]{36}$/.test(id) ? { createdAt: c, id } : undefined;
  } catch {
    return undefined;
  }
}

const notFound = () => fail(404, "not_found", "Account not found");

/** The accounts endpoints as plain functions of (user, input), so route handlers stay thin and tests hit real rows. */
export function accountsApi(db: Db) {
  const today = async (userId: string, given?: string) =>
    given ?? todayIn((await withUser(db, userId, (tx) => getProfile(tx, userId)))?.timezone ?? "UTC", new Date());

  return {
    async list(userId: string, query: unknown): Promise<ApiResult> {
      const q = parseBody(listQuerySchema, query);
      if (!q.ok) return q.result;
      const after = q.data.cursor ? decodeCursor(q.data.cursor) : undefined;
      if (q.data.cursor && !after) return fail(422, "validation_failed", "Invalid cursor", { cursor: "Invalid cursor" });
      const page = await withUser(db, userId, (tx) => listAccountsPage(tx, userId, { limit: q.data.limit, after }));
      const last = page.items.at(-1);
      return { status: 200, body: { items: page.items.map((item) => ({ ...item, cursorKey: undefined })), nextCursor: page.hasMore && last ? encodeCursor(last) : null } };
    },

    async create(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(createAccountSchema, input);
      if (!p.ok) return p.result;
      const opening = toMinor(p.data.openingBalance, p.data.currency, "openingBalance");
      if (!opening.ok) return opening.result;
      const date = await today(userId, p.data.date);
      const created = await withUser(db, userId, (tx) =>
        createAccountWithOpeningBalance(tx, userId, {
          name: p.data.name,
          type: p.data.type,
          currency: p.data.currency,
          openingBalanceMinor: opening.minor,
          date,
        }),
      );
      return { status: 201, body: { ...created, balanceMinor: opening.minor } };
    },

    async correct(userId: string, accountId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(correctionSchema, input);
      if (!p.ok) return p.result;
      const account = await withUser(db, userId, (tx) => getAccount(tx, userId, accountId));
      if (!account) return notFound();
      const entered = toMinor(p.data.balance, account.currency, "balance");
      if (!entered.ok) return entered.result;
      const date = await today(userId, p.data.date);
      const result = await withUser(db, userId, async (tx) => {
        const done = await correctBalance(tx, userId, accountId, { enteredMinor: entered.minor, date });
        return done && { ...done, balanceMinor: (await accountBalance(tx, userId, accountId)) ?? 0 };
      });
      return result ? { status: 200, body: result } : notFound();
    },

    async patch(userId: string, accountId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(patchAccountSchema, input);
      if (!p.ok) return p.result;
      const done = await withUser(db, userId, (tx) => setIncludeInForecast(tx, userId, accountId, p.data.includeInForecast));
      return done.ok ? { status: 200, body: { id: accountId, includeInForecast: p.data.includeInForecast } } : notFound();
    },

    async transfer(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(transferSchema, input);
      if (!p.ok) return p.result;
      const source = await withUser(db, userId, (tx) => getAccount(tx, userId, p.data.fromAccountId));
      if (!source) return notFound();
      const sent = toMinor(p.data.amount, source.currency, "amount");
      if (!sent.ok) return sent.result;
      const date = await today(userId, p.data.date);
      const result = await withUser(db, userId, (tx) =>
        createTransfer(tx, userId, {
          fromAccountId: p.data.fromAccountId,
          toAccountId: p.data.toAccountId,
          amountMinor: sent.minor,
          date,
          rate: p.data.rate,
        }),
      );
      if (result.ok) return { status: 201, body: result };
      const map = {
        not_found: fail(404, "not_found", "Account not found"),
        same_account: fail(422, "validation_failed", "Choose two different accounts", { toAccountId: "Choose a different account" }),
        invalid_amount: fail(422, "validation_failed", "Enter an amount above zero", { amount: "Enter an amount above zero" }),
        rate_required: fail(422, "rate_required", "Enter the exchange rate for this transfer", { rate: "Enter a rate" }),
      } as const;
      return map[result.reason];
    },
  };
}
