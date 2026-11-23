import type { CalendarDate, Certainty, ForecastMode } from "@float/engine";

// GET /api/snapshot: everything the engine needs, as plain JSON (PRD: "One snapshot endpoint gives the
// engine everything it needs"). Amounts are integer minor units in the currency of their account.

export interface SnapshotAccount {
  id: string;
  name: string;
  type: "bank" | "savings" | "cash" | "foreign" | "other";
  currency: string;
  balanceMinor: number;
  includeInForecast: boolean;
}

export interface SnapshotRate {
  from: string;
  to: string;
  /** numeric(18,8) as text, never a float. */
  rate: string;
  effectiveDate: CalendarDate | string;
  sourceNote: string | null;
}

/** The engine's Schedule as it travels in JSON: dates are plain strings until the mapper checks them. */
export type ScheduleJson =
  | { kind: "once"; date: string }
  | { kind: "daily" | "weekly" | "biweekly"; start: string; end?: string }
  | { kind: "monthly"; start: string; end?: string; day: number | "last-working-day" }
  | { kind: "custom"; dates: readonly string[] };

interface SnapshotRule {
  id: string;
  name: string;
  accountId: string;
  amountMinor: number;
  schedule: ScheduleJson;
  /** The rule's creation date in the user's timezone: occurrences before it are never overdue. */
  trackedFrom: CalendarDate | string;
}

export interface SnapshotIncome extends SnapshotRule {
  certainty: Certainty;
}

export interface SnapshotExpense extends SnapshotRule {
  kind: "bill" | "subscription" | "debt" | "variable" | "planned" | "one_time";
  paused: boolean;
}

export interface SnapshotOccurrence {
  ruleType: "income" | "expense";
  ruleId: string;
  scheduledDate: CalendarDate | string;
  status: "expected" | "received" | "paid" | "late" | "skipped" | "missed" | "overdue";
  actualDate: CalendarDate | string | null;
  overrideAmountMinor: number | null;
  overrideCertainty: Certainty | null;
}

export interface SnapshotCommitment {
  id: string;
  name: string;
  targetMinor: number;
  targetDate: string | null;
  linkedExpenseRuleId: string | null;
}

export interface Snapshot {
  /** When the server built it, so cached copies can say "as of" (FLT-PWA-04). */
  asOf: string;
  /** Today in the user's timezone. */
  today: CalendarDate | string;
  settings: { baseCurrency: string; timezone: string; bufferMinor: number; defaultMode: ForecastMode };
  accounts: SnapshotAccount[];
  /** The latest rate on or before today from each currency to the base currency. */
  rates: SnapshotRate[];
  incomes: SnapshotIncome[];
  expenses: SnapshotExpense[];
  occurrences: SnapshotOccurrence[];
  commitments: SnapshotCommitment[];
  /** Net amount each account holds toward each open commitment (top-ups minus releases). */
  reservations: { commitmentId: string; accountId: string; amountMinor: number }[];
}
