import { sql } from "drizzle-orm";
import { scheduleFromRRule } from "@float/engine";
import type { Tx } from "@/db/client";
import type { Snapshot } from "@/lib/snapshot/types";

/** Occurrence records older than this can't matter: the engine's overdue look-back is 30 days. */
const RECORD_LOOKBACK_DAYS = 31;

type Raw = Omit<Snapshot, "asOf" | "incomes" | "expenses"> & {
  incomes: (Omit<Snapshot["incomes"][number], "schedule"> & { rrule: string })[];
  expenses: (Omit<Snapshot["expenses"][number], "schedule"> & { rrule: string })[];
};

/**
 * Everything the engine needs in one statement: every statement is a network round trip, and this is
 * the hot path behind the home screen. "Today" is the user's date from Postgres, so the date filters
 * and the returned today can't disagree around midnight. Every subquery also filters on the user id
 * (barrier 1) under row-level security (barrier 2).
 */
export async function loadSnapshot(tx: Tx, userId: string): Promise<Omit<Snapshot, "asOf"> | undefined> {
  const result = await tx.execute<{ snapshot: Raw | null }>(sql`
    with u as (
      select id, base_currency, timezone, buffer_minor, default_mode, (now() at time zone timezone)::date as today
      from users where id = ${userId}
    )
    select json_build_object(
      'today', u.today::text,
      'settings', json_build_object('baseCurrency', u.base_currency, 'timezone', u.timezone, 'bufferMinor', u.buffer_minor, 'defaultMode', u.default_mode),
      'accounts', coalesce((
        select json_agg(json_build_object(
          'id', a.id, 'name', a.name, 'type', a.type, 'currency', a.currency, 'includeInForecast', a.include_in_forecast,
          'balanceMinor', coalesce((select sum(t.amount_minor) from transactions t where t.account_id = a.id and t.user_id = u.id), 0)
        ) order by a.created_at, a.id)
        from accounts a where a.user_id = u.id and a.archived_at is null), '[]'::json),
      'rates', coalesce((
        select json_agg(json_build_object('from', r.from_currency, 'to', r.to_currency, 'rate', r.rate::text, 'effectiveDate', r.effective_date::text, 'sourceNote', r.source_note) order by r.from_currency)
        from (
          select distinct on (from_currency) * from fx_rates
          where user_id = u.id and to_currency = u.base_currency and effective_date <= u.today
          order by from_currency, effective_date desc, created_at desc
        ) r), '[]'::json),
      'incomes', coalesce((
        select json_agg(json_build_object(
          'id', i.id, 'name', i.name, 'accountId', i.account_id, 'amountMinor', i.amount_minor, 'rrule', i.rrule,
          'certainty', i.certainty, 'trackedFrom', (i.created_at at time zone u.timezone)::date::text
        ) order by i.created_at, i.id)
        from income_sources i join accounts a on a.id = i.account_id and a.archived_at is null where i.user_id = u.id), '[]'::json),
      'expenses', coalesce((
        select json_agg(json_build_object(
          'id', e.id, 'name', e.name, 'accountId', e.account_id, 'amountMinor', e.amount_minor, 'rrule', e.rrule,
          'kind', e.kind, 'paused', e.paused, 'trackedFrom', (e.created_at at time zone u.timezone)::date::text
        ) order by e.created_at, e.id)
        from expense_rules e join accounts a on a.id = e.account_id and a.archived_at is null where e.user_id = u.id), '[]'::json),
      'occurrences', coalesce((
        select json_agg(json_build_object(
          'ruleType', o.rule_type, 'ruleId', o.rule_id, 'scheduledDate', o.scheduled_date::text, 'status', o.status,
          'actualDate', o.actual_date::text, 'overrideAmountMinor', o.override_amount_minor, 'overrideCertainty', o.override_certainty
        ) order by o.scheduled_date, o.rule_id)
        from occurrences o
        where o.user_id = u.id
          and (o.status = 'late' or o.scheduled_date between u.today - ${RECORD_LOOKBACK_DAYS}::int and u.today + 91)), '[]'::json),
      'commitments', coalesce((
        select json_agg(json_build_object(
          'id', c.id, 'name', c.name, 'targetMinor', c.target_minor, 'targetDate', c.target_date::text, 'linkedExpenseRuleId', c.linked_expense_rule_id
        ) order by c.created_at, c.id)
        from commitments c where c.user_id = u.id and c.released_at is null), '[]'::json),
      'reservations', coalesce((
        select json_agg(json_build_object('commitmentId', r.commitment_id, 'accountId', r.account_id, 'amountMinor', r.total) order by r.commitment_id, r.account_id)
        from (
          select r.commitment_id, r.account_id, sum(r.amount_minor) as total
          from reservations r join commitments c on c.id = r.commitment_id and c.user_id = r.user_id
          join accounts a on a.id = r.account_id and a.archived_at is null
          where r.user_id = u.id and c.released_at is null
          group by r.commitment_id, r.account_id
          having sum(r.amount_minor) <> 0
        ) r), '[]'::json)
    ) as snapshot
    from u
  `);
  const raw = result.rows[0]?.snapshot;
  if (!raw) return undefined;
  return {
    ...raw,
    accounts: raw.accounts.map((a) => ({ ...a, balanceMinor: Number(a.balanceMinor) })),
    reservations: raw.reservations.map((r) => ({ ...r, amountMinor: Number(r.amountMinor) })),
    incomes: raw.incomes.map(({ rrule, ...rest }) => ({ ...rest, schedule: scheduleFromRRule(rrule) })),
    expenses: raw.expenses.map(({ rrule, ...rest }) => ({ ...rest, schedule: scheduleFromRRule(rrule) })),
  };
}
