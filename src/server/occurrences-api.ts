import { calendarDate, occurrenceDates, todayIn } from "@float/engine";
import { withUser, type Db } from "@/db/client";
import { consumeReservations, getOccurrence, recordSettlement, saveOccurrence } from "@/db/repos/occurrences";
import { getExpense, getIncome } from "@/db/repos/rules";
import { markOccurrenceSchema, occurrenceKeySchema } from "@/lib/schemas/occurrences";
import { fail, invalid, parseBody, toPositiveMinor, type ApiResult } from "@/server/api-helpers";
import { getProfile } from "@/server/users";

const FITS = { income: ["received", "late", "missed", "expected"], expense: ["paid", "skipped", "late", "expected"] } as const;
const SETTLED = new Set(["received", "paid"]);

function present(row: Awaited<ReturnType<typeof saveOccurrence>>) {
  return {
    ruleType: row.ruleType,
    ruleId: row.ruleId,
    scheduledDate: row.scheduledDate,
    status: row.status,
    actualDate: row.actualDate,
    actualAmountMinor: row.actualAmountMinor,
    overrideAmountMinor: row.overrideAmountMinor,
    overrideCertainty: row.overrideCertainty,
  };
}

/** PATCH /api/occurrences/:ruleType/:ruleId/:date. One transaction per call. */
export function occurrencesApi(db: Db) {
  return {
    async mark(userId: string, params: unknown, input: unknown): Promise<ApiResult> {
      const k = parseBody(occurrenceKeySchema, params);
      if (!k.ok) return fail(404, "not_found", "Not found");
      const p = parseBody(markOccurrenceSchema, input);
      if (!p.ok) return p.result;
      const { ruleType, ruleId, date } = k.data;
      const body = p.data;

      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        const rule = ruleType === "income" ? await getIncome(tx, userId, ruleId) : await getExpense(tx, userId, ruleId);
        if (!rule) return fail(404, "not_found", "Not found");
        if (!(FITS[ruleType] as readonly string[]).includes(body.status)) {
          return invalid({ status: ruleType === "income" ? "Income can be received, late or missed" : "An expense can be paid, skipped or late" });
        }
        if (body.status === "expected" && body.certainty !== undefined && ruleType !== "income") return invalid({ certainty: "Only income has certainty" });
        const scheduled = calendarDate(date);
        if (occurrenceDates(rule.schedule, scheduled, scheduled).length !== 1) return invalid({ date: "This item isn't due on that date" });

        const existing = await getOccurrence(tx, userId, ruleType, ruleId, date);
        if (existing && SETTLED.has(existing.status)) return fail(409, "already_settled", "This was already recorded. Undo it before changing it.");
        const key = { ruleType, ruleId, scheduledDate: date };

        switch (body.status) {
          case "received":
          case "paid": {
            const expected = existing?.overrideAmountMinor ?? rule.amountMinor;
            let amountMinor = expected;
            if (body.amount !== undefined) {
              const parsed = toPositiveMinor(body.amount, rule.currency, "amount");
              if (!parsed.ok) return parsed.result;
              amountMinor = parsed.minor;
            }
            const profile = await getProfile(tx, userId);
            const actualDate = body.date ?? todayIn(profile?.timezone ?? "UTC", new Date());
            const row = await saveOccurrence(tx, userId, key, { status: body.status, actualDate, actualAmountMinor: amountMinor });
            await recordSettlement(tx, userId, {
              accountId: rule.accountId,
              occurrenceId: row.id,
              date: actualDate,
              amountMinor,
              kind: ruleType,
              description: rule.name,
              category: "category" in rule ? rule.category : null,
            });
            if (ruleType === "expense") await consumeReservations(tx, userId, ruleId, rule.accountId, amountMinor);
            return { status: 200, body: present(row) };
          }
          case "late":
            return { status: 200, body: present(await saveOccurrence(tx, userId, key, { status: "late", actualDate: body.newDate })) };
          case "missed":
          case "skipped":
            return { status: 200, body: present(await saveOccurrence(tx, userId, key, { status: body.status, actualDate: null })) };
          case "expected": {
            let overrideAmountMinor = existing?.overrideAmountMinor ?? null;
            if (body.amount !== undefined) {
              if (body.amount === null) overrideAmountMinor = null;
              else {
                const parsed = toPositiveMinor(body.amount, rule.currency, "amount");
                if (!parsed.ok) return parsed.result;
                overrideAmountMinor = parsed.minor;
              }
            }
            const overrideCertainty = body.certainty !== undefined ? body.certainty : (existing?.overrideCertainty ?? null);
            return { status: 200, body: present(await saveOccurrence(tx, userId, key, { status: "expected", actualDate: null, overrideAmountMinor, overrideCertainty })) };
          }
        }
      });
    },
  };
}
