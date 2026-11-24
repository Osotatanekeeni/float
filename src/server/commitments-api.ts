import { withUser, type Db } from "@/db/client";
import { addReservation, createCommitment, heldIn, isOpenCommitment, listCommitments, overReserved, releaseCommitment } from "@/db/repos/commitments";
import { accountCurrency, getExpense } from "@/db/repos/rules";
import { changeReservationSchema, createCommitmentSchema } from "@/lib/schemas/commitments";
import { fail, invalid, isUuid, parseBody, toPositiveMinor, type ApiResult } from "@/server/api-helpers";
import { getProfile } from "@/server/users";

const notFound = () => fail(404, "not_found", "Commitment not found");
const warningsFor = (ids: string[]) => ids.map((accountId) => ({ accountId, code: "over_reserved", message: "More is reserved than this account holds" }));

/** /api/commitments (FLT-COM-01, 03). One transaction per call. */
export function commitmentsApi(db: Db) {
  return {
    async list(userId: string): Promise<ApiResult> {
      const items = await withUser(db, userId, (tx) => listCommitments(tx, userId));
      return { status: 200, body: { items, nextCursor: null } };
    },

    async create(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(createCommitmentSchema, input);
      if (!p.ok) return p.result;
      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        const profile = await getProfile(tx, userId);
        const target = toPositiveMinor(p.data.target, profile?.baseCurrency ?? "NGN", "target");
        if (!target.ok) return target.result;
        if (p.data.linkedExpenseRuleId && !(await getExpense(tx, userId, p.data.linkedExpenseRuleId))) {
          return invalid({ linkedExpenseRuleId: "Choose one of your expenses" });
        }
        const reserve: { accountId: string; amountMinor: number }[] = [];
        for (const r of p.data.reserve ?? []) {
          const currency = await accountCurrency(tx, userId, r.accountId);
          if (!currency) return invalid({ reserve: "Choose one of your accounts" });
          const amount = toPositiveMinor(r.amount, currency, "reserve");
          if (!amount.ok) return amount.result;
          reserve.push({ accountId: r.accountId, amountMinor: amount.minor });
        }
        const id = await createCommitment(tx, userId, { name: p.data.name, targetMinor: target.minor, targetDate: p.data.targetDate, linkedExpenseRuleId: p.data.linkedExpenseRuleId, reserve });
        const [created] = await listCommitments(tx, userId, id);
        const warnings = warningsFor(await overReserved(tx, userId, reserve.map((r) => r.accountId)));
        return { status: 201, body: { ...created, warnings } };
      });
    },

    async change(userId: string, id: string, input: unknown): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const p = parseBody(changeReservationSchema, input);
      if (!p.ok) return p.result;
      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        if (!(await isOpenCommitment(tx, userId, id))) return notFound();
        const currency = await accountCurrency(tx, userId, p.data.accountId);
        if (!currency) return invalid({ accountId: "Choose one of your accounts" });
        const amount = toPositiveMinor(p.data.amount, currency, "amount");
        if (!amount.ok) return amount.result;
        if (p.data.direction === "reduce" && amount.minor > (await heldIn(tx, userId, id, p.data.accountId))) {
          return invalid({ amount: "That is more than this account holds for it" });
        }
        await addReservation(tx, userId, id, p.data.accountId, p.data.direction === "top-up" ? amount.minor : -amount.minor);
        const [updated] = await listCommitments(tx, userId, id);
        const warnings = p.data.direction === "top-up" ? warningsFor(await overReserved(tx, userId, [p.data.accountId])) : [];
        return { status: 200, body: { ...updated, warnings } };
      });
    },

    async release(userId: string, id: string): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const released = await withUser(db, userId, (tx) => releaseCommitment(tx, userId, id));
      return released ? { status: 200, body: { id, released: true } } : notFound();
    },
  };
}
