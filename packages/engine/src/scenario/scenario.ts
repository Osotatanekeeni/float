import { subtract, type Money } from "../money";
import type { CalendarDate } from "../dates";
import { occurrenceDates, type Schedule } from "../schedule";
import { forecast, safeToSpend, type Forecast, type ForecastInput, type ForecastMode, type OccurrenceRecord } from "../forecast";
import type { AppliedScenario, ScenarioChange, ScenarioComparison, Verdict } from "./types";

const isOccurrence = (schedule: Schedule, date: CalendarDate) => occurrenceDates(schedule, date, date).length === 1;

/**
 * Applies changes, in order, to a copy of the snapshot (invariant 5). Delays, skips and single
 * removals become occurrence records, so the engine treats them exactly like real ones.
 */
export function applyScenario(input: ForecastInput, changes: readonly ScenarioChange[]): AppliedScenario {
  let { incomes, expenses, reservations, buffer } = input;
  let records: readonly OccurrenceRecord[] = input.occurrences ?? [];
  let mode: ForecastMode | undefined;
  const stale: { index: number; change: ScenarioChange }[] = [];

  const accountExists = (id: string) => input.accounts.some((a) => a.id === id);
  const record = (next: OccurrenceRecord) => {
    const same = (r: OccurrenceRecord) => r.ruleType === next.ruleType && r.ruleId === next.ruleId && r.scheduledDate === next.scheduledDate;
    // Keep a real record's overrides; the new status (and only its own new date) replaces the rest.
    const merged: OccurrenceRecord = { ...records.find(same), ...next, rescheduledTo: next.rescheduledTo };
    records = [...records.filter((r) => !same(r)), merged];
  };

  const applyOne = (change: ScenarioChange, index: number): boolean => {
    switch (change.type) {
      case "add-expense":
        if (!accountExists(change.accountId)) return false;
        expenses = [...expenses, { id: `scenario-${index}`, name: change.name, accountId: change.accountId, amount: change.amount, schedule: { kind: "once", date: change.date } }];
        return true;
      case "add-income":
        if (!accountExists(change.accountId)) return false;
        incomes = [...incomes, { id: `scenario-${index}`, name: change.name, accountId: change.accountId, amount: change.amount, schedule: change.schedule, certainty: change.certainty }];
        return true;
      case "delay-income": {
        const rule = incomes.find((r) => r.id === change.incomeId);
        if (!rule || !isOccurrence(rule.schedule, change.scheduledDate)) return false;
        record({ ruleType: "income", ruleId: rule.id, scheduledDate: change.scheduledDate, status: "late", rescheduledTo: change.newDate });
        return true;
      }
      case "remove-income": {
        const rule = incomes.find((r) => r.id === change.incomeId);
        if (!rule) return false;
        if (change.scheduledDate === undefined) {
          incomes = incomes.filter((r) => r !== rule);
          return true;
        }
        if (!isOccurrence(rule.schedule, change.scheduledDate)) return false;
        record({ ruleType: "income", ruleId: rule.id, scheduledDate: change.scheduledDate, status: "missed" });
        return true;
      }
      case "skip-expense": {
        const rule = expenses.find((r) => r.id === change.expenseId);
        if (!rule || !isOccurrence(rule.schedule, change.scheduledDate)) return false;
        record({ ruleType: "expense", ruleId: rule.id, scheduledDate: change.scheduledDate, status: "skipped" });
        return true;
      }
      case "remove-expense": {
        const before = expenses.length;
        expenses = expenses.filter((r) => r.id !== change.expenseId);
        return expenses.length < before;
      }
      case "change-amount":
        if (change.ruleType === "income") {
          if (!incomes.some((r) => r.id === change.ruleId)) return false;
          incomes = incomes.map((r) => (r.id === change.ruleId ? { ...r, amount: change.amount } : r));
        } else {
          if (!expenses.some((r) => r.id === change.ruleId)) return false;
          expenses = expenses.map((r) => (r.id === change.ruleId ? { ...r, amount: change.amount } : r));
        }
        return true;
      case "change-reservation": {
        if (!input.commitments.some((c) => c.id === change.commitmentId) || !accountExists(change.accountId)) return false;
        const others = reservations.filter((r) => !(r.commitmentId === change.commitmentId && r.accountId === change.accountId));
        reservations = change.amount.amountMinor === 0 ? others : [...others, { commitmentId: change.commitmentId, accountId: change.accountId, amount: change.amount }];
        return true;
      }
      case "change-buffer":
        buffer = change.amount;
        return true;
      case "change-mode":
        mode = change.mode;
        return true;
    }
  };

  changes.forEach((change, index) => {
    if (!applyOne(change, index)) stale.push({ index, change });
  });

  return { input: { ...input, incomes, expenses, reservations, buffer, occurrences: records }, mode, stale };
}

/** FLT-SIM-03: judged on the Cautious forecast (D1) against the scenario's buffer. */
export function verdictFor(input: ForecastInput): Verdict {
  const cautious = forecast(input, "cautious");
  const { lowest } = cautious;
  const buffer = input.buffer.amountMinor;
  if (lowest.balance.amountMinor < buffer) {
    const first = cautious.days.find((day) => day.balance.amountMinor < buffer)!;
    return { kind: "not-affordable", lowest, firstBelowBuffer: first.date };
  }
  // Within 20% above the buffer, in integers: lowest < buffer * 1.2.
  return { kind: lowest.balance.amountMinor * 5 < buffer * 6 ? "close-to-buffer" : "affordable", lowest };
}

function milestoneDeltas(a: Forecast, b: Forecast): Forecast["milestones"] {
  const delta = (n: 7 | 14 | 30 | 60 | 90): Money => subtract(a.milestones[n], b.milestones[n]);
  return { 7: delta(7), 14: delta(14), 30: delta(30), 60: delta(60), 90: delta(90) };
}

/** Real and scenario side by side, with deltas as scenario minus real (FLT-SIM-02). */
export function compareScenario(input: ForecastInput, changes: readonly ScenarioChange[], mode: ForecastMode): ScenarioComparison {
  const applied = applyScenario(input, changes);
  const real = { forecast: forecast(input, mode), safeToSpend: safeToSpend(input) };
  const scenario = { forecast: forecast(applied.input, applied.mode ?? mode), safeToSpend: safeToSpend(applied.input) };
  return {
    real,
    scenario,
    deltas: {
      safeToSpend: subtract(scenario.safeToSpend.total, real.safeToSpend.total),
      lowest: subtract(scenario.forecast.lowest.balance, real.forecast.lowest.balance),
      milestones: milestoneDeltas(scenario.forecast, real.forecast),
    },
    verdict: verdictFor(applied.input),
    stale: applied.stale,
  };
}

