import { randomUUID } from "node:crypto";
import { convert, fxRate, money, type CalendarDate } from "@float/engine";
import type { Tx } from "@/db/client";
import { transactions } from "@/db/schema";
import { getAccount } from "@/db/repos/accounts";

export type TransferResult =
  | { ok: true; transferGroupId: string; sentMinor: number; receivedMinor: number }
  | { ok: false; reason: "not_found" | "same_account" | "invalid_amount" | "rate_required" };

interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  /** In the source account's currency. */
  amountMinor: number;
  date: string;
  /** User-entered (D5); required when the two accounts use different currencies. */
  rate?: { value: string; effectiveDate: string };
}

/**
 * FLT-ACC-04: two linked transactions written in the caller's transaction, so both exist or neither.
 * A cross-currency transfer converts at the rate the user entered and records it on both legs.
 */
export async function createTransfer(tx: Tx, userId: string, input: TransferInput): Promise<TransferResult> {
  if (input.fromAccountId === input.toAccountId) return { ok: false, reason: "same_account" };
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) return { ok: false, reason: "invalid_amount" };

  const from = await getAccount(tx, userId, input.fromAccountId);
  const to = await getAccount(tx, userId, input.toAccountId);
  if (!from || !to) return { ok: false, reason: "not_found" };

  let receivedMinor = input.amountMinor;
  let note = "Transfer";
  if (from.currency !== to.currency) {
    if (!input.rate) return { ok: false, reason: "rate_required" };
    const applied = fxRate({
      from: from.currency,
      to: to.currency,
      rate: input.rate.value,
      effectiveDate: input.rate.effectiveDate as CalendarDate,
    });
    receivedMinor = convert(money(input.amountMinor, from.currency), applied).result.amountMinor;
    note = `Transfer at 1 ${from.currency} = ${applied.rate} ${to.currency} (rate of ${applied.effectiveDate})`;
  }

  const transferGroupId = randomUUID();
  await tx.insert(transactions).values([
    { userId, accountId: from.id, date: input.date, amountMinor: -input.amountMinor, kind: "transfer_out", description: note, transferGroupId },
    { userId, accountId: to.id, date: input.date, amountMinor: receivedMinor, kind: "transfer_in", description: note, transferGroupId },
  ]);
  return { ok: true, transferGroupId, sentMinor: input.amountMinor, receivedMinor };
}
