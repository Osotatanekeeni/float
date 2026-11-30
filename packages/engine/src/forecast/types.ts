import type { CalendarDate } from "../dates";
import type { CurrencyCode, FxRate, Money } from "../money";
import type { Schedule } from "../schedule";

/** Which income counts (FLT-FCT-02). Safe-to-Spend always uses "cautious" (D1). */
export type ForecastMode = "cautious" | "expected" | "optimistic";

export type Certainty = "confirmed" | "estimated" | "uncertain";

export interface ForecastAccount {
  readonly id: string;
  readonly balance: Money;
  readonly includeInForecast: boolean;
}

export interface IncomeRule {
  readonly id: string;
  readonly name: string;
  readonly accountId: string;
  readonly amount: Money;
  readonly schedule: Schedule;
  readonly certainty: Certainty;
  /** When Float started tracking the rule; occurrences before it are never overdue. */
  readonly trackedFrom?: CalendarDate;
}

export interface ExpenseRule {
  readonly id: string;
  readonly name: string;
  readonly accountId: string;
  readonly amount: Money;
  readonly schedule: Schedule;
  readonly paused?: boolean;
  /** When Float started tracking the rule; occurrences before it are never overdue. */
  readonly trackedFrom?: CalendarDate;
}

/**
 * What the user recorded about one dated instance of a rule (PRD: occurrences table). Income can be
 * received, late or missed (FLT-INC-04); expenses paid, skipped or late (FLT-EXP-02). "expected"
 * keeps the occurrence open and only applies the overrides.
 */
export interface OccurrenceRecord {
  readonly ruleType: "income" | "expense";
  readonly ruleId: string;
  readonly scheduledDate: CalendarDate;
  readonly status: "expected" | "received" | "late" | "missed" | "paid" | "skipped";
  /** The new expected date, for "late". */
  readonly rescheduledTo?: CalendarDate;
  /** In the rule's currency. */
  readonly overrideAmount?: Money;
  /** Income only (FLT-INC-03). */
  readonly overrideCertainty?: Certainty;
}

/** Money held in one account toward a commitment (FLT-COM-01). */
export interface Reservation {
  readonly commitmentId: string;
  readonly accountId: string;
  readonly amount: Money;
}

/** A commitment that pays an expense consumes its reservation instead of available (FLT-COM-02). */
export interface Commitment {
  readonly id: string;
  readonly linkedExpenseRuleId?: string;
}

/** Everything the engine needs, as served by the snapshot endpoint. */
export interface ForecastInput {
  readonly today: CalendarDate;
  readonly baseCurrency: CurrencyCode;
  readonly buffer: Money;
  readonly accounts: readonly ForecastAccount[];
  /** Rates from each foreign currency to the base currency (D5). */
  readonly rates: readonly FxRate[];
  readonly incomes: readonly IncomeRule[];
  readonly expenses: readonly ExpenseRule[];
  readonly commitments: readonly Commitment[];
  readonly reservations: readonly Reservation[];
  readonly occurrences?: readonly OccurrenceRecord[];
}

export type ExclusionReason = "mode" | "account-excluded";

/** One dated item on the timeline (FLT-FCT-01). Amounts are in the base currency. */
export interface TimelineEntry {
  readonly date: CalendarDate;
  readonly ruleType: "income" | "expense";
  readonly ruleId: string;
  /** The rule's own date for this occurrence; the key for recording what happened. */
  readonly scheduledDate: CalendarDate;
  /** "late": moved to a new date. "overdue": its date has passed unmarked, so it sits on today. */
  readonly status?: "late" | "overdue";
  readonly name: string;
  readonly certainty?: Certainty;
  /** Signed: income positive, expense negative. */
  readonly amount: Money;
  /** The part of an expense paid from a reservation, so it leaves available unchanged. */
  readonly fromReservation: Money;
  /** Signed change to projected available; zero when excluded. */
  readonly effect: Money;
  readonly excluded?: ExclusionReason;
  /** Projected available at the end of this entry. */
  readonly running: Money;
}

export interface DayBalance {
  readonly date: CalendarDate;
  readonly balance: Money;
}

export interface Forecast {
  readonly mode: ForecastMode;
  readonly today: CalendarDate;
  readonly total: Money;
  readonly reserved: Money;
  /** Total minus reserved: P(0) before today's items. */
  readonly available: Money;
  readonly entries: readonly TimelineEntry[];
  /** P(d) for d = 0 to 90, end of day. */
  readonly days: readonly DayBalance[];
  readonly lowest: DayBalance;
  /** P(d) at 7, 14, 30, 60 and 90 days (FLT-FCT-05). */
  readonly milestones: Readonly<Record<7 | 14 | 30 | 60 | 90, Money>>;
  /** Every rate the forecast used, so each converted figure can show its date. */
  readonly ratesUsed: readonly FxRate[];
}

export interface SafeToSpend {
  /** max(0, lowest P(d) - buffer) in Cautious mode (D1, D2). */
  readonly total: Money;
  readonly lowest: DayBalance;
  readonly buffer: Money;
  /** How far the lowest point falls short of the buffer; absent when it doesn't. */
  readonly shortfall?: Money;
  /** Spread until the next confirmed income; absent when none is due within 90 days. */
  readonly perDay?: { readonly amount: Money; readonly days: number; readonly until: CalendarDate };
}
