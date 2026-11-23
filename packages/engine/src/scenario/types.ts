import type { CalendarDate } from "../dates";
import type { Money } from "../money";
import type { Schedule } from "../schedule";
import type { Certainty, DayBalance, Forecast, ForecastInput, ForecastMode, SafeToSpend } from "../forecast";

/**
 * One hypothetical change (FLT-SIM-01). A scenario is a list of these, applied to a copy of the
 * real snapshot at calculation time; the real data never changes (invariant 5).
 */
export type ScenarioChange =
  | { readonly type: "add-expense"; readonly name: string; readonly accountId: string; readonly amount: Money; readonly date: CalendarDate }
  | { readonly type: "add-income"; readonly name: string; readonly accountId: string; readonly amount: Money; readonly schedule: Schedule; readonly certainty: Certainty }
  | { readonly type: "delay-income"; readonly incomeId: string; readonly scheduledDate: CalendarDate; readonly newDate: CalendarDate }
  /** Without a date, the whole source goes; with one, just that occurrence. */
  | { readonly type: "remove-income"; readonly incomeId: string; readonly scheduledDate?: CalendarDate }
  | { readonly type: "skip-expense"; readonly expenseId: string; readonly scheduledDate: CalendarDate }
  | { readonly type: "remove-expense"; readonly expenseId: string }
  | { readonly type: "change-amount"; readonly ruleType: "income" | "expense"; readonly ruleId: string; readonly amount: Money }
  /** Sets what one account holds toward a commitment; zero releases it. */
  | { readonly type: "change-reservation"; readonly commitmentId: string; readonly accountId: string; readonly amount: Money }
  | { readonly type: "change-buffer"; readonly amount: Money }
  | { readonly type: "change-mode"; readonly mode: ForecastMode };

export interface AppliedScenario {
  readonly input: ForecastInput;
  /** The chart mode the scenario asks for, if it changes it. Safe-to-Spend stays Cautious (D1). */
  readonly mode?: ForecastMode;
  /** Changes that refer to something no longer in the real data; shown with a warning, not applied (FLT-SIM-05). */
  readonly stale: readonly { readonly index: number; readonly change: ScenarioChange }[];
}

/** FLT-SIM-03, from rules. "close" means the lowest point is within 20% above the buffer. */
export type Verdict =
  | { readonly kind: "affordable"; readonly lowest: DayBalance }
  | { readonly kind: "close-to-buffer"; readonly lowest: DayBalance }
  | { readonly kind: "not-affordable"; readonly lowest: DayBalance; readonly firstBelowBuffer: CalendarDate };

export interface ScenarioComparison {
  readonly real: { readonly forecast: Forecast; readonly safeToSpend: SafeToSpend };
  readonly scenario: { readonly forecast: Forecast; readonly safeToSpend: SafeToSpend };
  /** Scenario minus real (FLT-SIM-02). */
  readonly deltas: {
    readonly safeToSpend: Money;
    readonly lowest: Money;
    readonly milestones: Forecast["milestones"];
  };
  readonly verdict: Verdict;
  readonly stale: AppliedScenario["stale"];
}
