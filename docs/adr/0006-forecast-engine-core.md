# ADR 0006: Forecast engine core and recurrence expansion

- Status: accepted
- Date: 2026-11-23
- Milestone: M1 (forecast engine)
- Requirements: FLT-INC-02, FLT-FCT-01, 02, 05, 07, 10, FLT-COM-01, 02, FLT-EXP-03

## Context

The forecast must run in under 50 ms for 20 accounts and 200 rules (FLT-FCT-10), in the browser and
on the server, and give identical results in both (invariant 2). The stack table named rrule.js for
recurrence. Expanding 200 rules over 90 days through rrule.js took 66 ms on average for a cold
forecast plus Safe-to-Spend on a laptop, before counting slower phones.

## Decisions

1. **Schedules are a closed, typed union** (`once`, `daily`, `weekly`, `biweekly`, `monthly` on a
   day or the last working day, `custom` dates). The `rrule` column stores RFC 5545 text written by
   `scheduleToRRule`; `scheduleFromRRule` accepts only that grammar and rejects anything else.
   Day 29 to 31 is written as `BYMONTHDAY=28..N;BYSETPOS=-1`, so the 31st falls on the last day of
   shorter months.

2. **The engine expands schedules with its own date arithmetic; rrule.js is the test oracle.** A
   fast-check property expands thousands of random schedules and windows both ways and requires
   identical dates. rrule.js is a dev dependency only. This took the cold benchmark from 66 ms to
   17 ms. If the schedule grammar grows (yearly, nth weekday), the oracle test covers the new kind
   before it ships.

3. **Expansions are memoised per schedule object and window** in a `WeakMap`. Schedules are
   readonly, a forecast and Safe-to-Spend share rules, and a scenario copies only the rules it
   changes, so simulator recalculations reuse most expansions.

4. **`forecast(input, mode)` is a pure function of the snapshot.** Steps follow PRD 2.5: expand,
   filter by mode, convert to the base currency at the stored rate, let reservations pay linked
   expenses, accumulate P(d) for d = 0 to 90. Excluded items stay on the timeline with a reason
   (`mode`, `account-excluded`) so the breakdown can list them. A foreign currency with no stored
   rate is an error, never a guess.

5. **`safeToSpend(input)` always runs Cautious** (D1), whatever mode the chart shows: max(0, lowest
   P(d) minus buffer), the shortfall when below, and a per-day figure until the next confirmed
   income after today, rounded down so it never overstates. No confirmed income within 90 days
   means no per-day figure.

6. **Reservations** lower available immediately; an expense linked to a commitment draws on what
   is left of its reservation first, so paying ₦200,000 rent from a ₦200,000 reservation leaves
   available unchanged. Reservations held in accounts excluded from forecasts are ignored.

## Consequences

- The PRD's worked example (₦167,000) is a shared fixture, `workedExample()`, for app tests too.
- `pnpm bench` asserts p75 under 50 ms for cold and warm runs. It is not part of `pnpm test`.
- Last working day means Monday to Friday; public holidays are not modelled.
- Not yet covered: occurrence statuses (received, late, missed, overdue, skipped), the INC-06
  auto-downgrade, amount ranges, price changes and scenarios. They layer onto the same input.
