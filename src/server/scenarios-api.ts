import { z } from "zod";
import { occurrenceDates, todayIn, type ScenarioChange } from "@float/engine";
import { withUser, type Db, type Tx } from "@/db/client";
import { addReservation, heldIn, isOpenCommitment } from "@/db/repos/commitments";
import { saveOccurrence } from "@/db/repos/occurrences";
import { accountCurrency, createExpense, createIncome, deleteRule, getExpense, getIncome, updateExpense, updateIncome } from "@/db/repos/rules";
import { deleteScenario, listScenarios, saveScenario } from "@/db/repos/scenarios";
import { updateSettings } from "@/db/repos/settings";
import { scenarioChangeSchema, saveScenarioSchema } from "@/lib/schemas/scenarios";
import { fail, isUuid, parseBody, type ApiResult } from "@/server/api-helpers";
import { getProfile } from "@/server/users";

const applySchema = z.object({ changes: z.array(scenarioChangeSchema).min(1, "Nothing to apply").max(50) });

/**
 * Turns one scenario change into the matching real edit (SIM-04). Returns false when it refers to
 * something that no longer exists; the caller reports it and applies nothing for it.
 */
async function applyChange(tx: Tx, userId: string, change: ScenarioChange, today: string): Promise<boolean> {
  const isDue = (schedule: Parameters<typeof occurrenceDates>[0], date: string) => occurrenceDates(schedule, date as never, date as never).length === 1;
  switch (change.type) {
    case "add-expense": {
      const currency = await accountCurrency(tx, userId, change.accountId);
      if (!currency) return false;
      const date = change.date < today ? today : change.date;
      await createExpense(tx, userId, { name: change.name, accountId: change.accountId, amountMinor: change.amount.amountMinor, kind: "planned", schedule: { kind: "once", date: date as never } }, currency);
      return true;
    }
    case "add-income": {
      const currency = await accountCurrency(tx, userId, change.accountId);
      if (!currency) return false;
      await createIncome(tx, userId, { name: change.name, accountId: change.accountId, amountMinor: change.amount.amountMinor, certainty: change.certainty, schedule: change.schedule }, currency);
      return true;
    }
    case "delay-income": {
      const rule = await getIncome(tx, userId, change.incomeId);
      if (!rule || !isDue(rule.schedule, change.scheduledDate)) return false;
      await saveOccurrence(tx, userId, { ruleType: "income", ruleId: rule.id, scheduledDate: change.scheduledDate }, { status: "late", actualDate: change.newDate });
      return true;
    }
    case "remove-income": {
      if (!change.scheduledDate) return deleteRule(tx, userId, "income", change.incomeId);
      const rule = await getIncome(tx, userId, change.incomeId);
      if (!rule || !isDue(rule.schedule, change.scheduledDate)) return false;
      await saveOccurrence(tx, userId, { ruleType: "income", ruleId: rule.id, scheduledDate: change.scheduledDate }, { status: "missed", actualDate: null });
      return true;
    }
    case "skip-expense": {
      const rule = await getExpense(tx, userId, change.expenseId);
      if (!rule || !isDue(rule.schedule, change.scheduledDate)) return false;
      await saveOccurrence(tx, userId, { ruleType: "expense", ruleId: rule.id, scheduledDate: change.scheduledDate }, { status: "skipped", actualDate: null });
      return true;
    }
    case "remove-expense":
      return deleteRule(tx, userId, "expense", change.expenseId);
    case "change-amount": {
      const rule = change.ruleType === "income" ? await getIncome(tx, userId, change.ruleId) : await getExpense(tx, userId, change.ruleId);
      if (!rule || rule.currency !== change.amount.currency || change.amount.amountMinor <= 0) return false;
      const updated = change.ruleType === "income"
        ? await updateIncome(tx, userId, rule.id, { amountMinor: change.amount.amountMinor }, rule.currency)
        : await updateExpense(tx, userId, rule.id, { amountMinor: change.amount.amountMinor }, rule.currency);
      return Boolean(updated);
    }
    case "change-reservation": {
      if (!(await isOpenCommitment(tx, userId, change.commitmentId))) return false;
      const currency = await accountCurrency(tx, userId, change.accountId);
      if (!currency || currency !== change.amount.currency) return false;
      const delta = change.amount.amountMinor - (await heldIn(tx, userId, change.commitmentId, change.accountId));
      if (delta !== 0) await addReservation(tx, userId, change.commitmentId, change.accountId, delta);
      return true;
    }
    case "change-buffer": {
      const profile = await getProfile(tx, userId);
      if (!profile || profile.baseCurrency !== change.amount.currency) return false;
      await updateSettings(tx, userId, { bufferMinor: change.amount.amountMinor });
      return true;
    }
    case "change-mode":
      await updateSettings(tx, userId, { defaultMode: change.mode });
      return true;
  }
}

const notFound = () => fail(404, "not_found", "Scenario not found");

/** /api/scenarios (SIM-01, 05). Saving never touches real data (invariant 5). One transaction per call. */
export function scenariosApi(db: Db) {
  return {
    async list(userId: string): Promise<ApiResult> {
      const items = await withUser(db, userId, (tx) => listScenarios(tx, userId));
      return { status: 200, body: { items, nextCursor: null } };
    },
    async create(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(saveScenarioSchema, input);
      if (!p.ok) return p.result;
      const id = await withUser(db, userId, (tx) => saveScenario(tx, userId, p.data));
      return { status: 201, body: { id, ...p.data } };
    },
    async update(userId: string, id: string, input: unknown): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const p = parseBody(saveScenarioSchema, input);
      if (!p.ok) return p.result;
      const saved = await withUser(db, userId, (tx) => saveScenario(tx, userId, p.data, id));
      return saved ? { status: 200, body: { id, ...p.data } } : notFound();
    },
    /** SIM-04: applies exactly the listed changes to real data, all or nothing, in one transaction. */
    async apply(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(applySchema, input);
      if (!p.ok) return p.result;
      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        const profile = await getProfile(tx, userId);
        if (!profile) return fail(404, "not_found", "Profile not found");
        const today = todayIn(profile.timezone, new Date());
        const skipped: number[] = [];
        for (const [index, change] of p.data.changes.entries()) {
          if (!(await applyChange(tx, userId, change, today))) skipped.push(index);
        }
        return { status: 200, body: { applied: p.data.changes.length - skipped.length, skipped } };
      });
    },

    async remove(userId: string, id: string): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const removed = await withUser(db, userId, (tx) => deleteScenario(tx, userId, id));
      return removed ? { status: 204, body: null } : notFound();
    },
  };
}
