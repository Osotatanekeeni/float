# ADR 0008: Scenarios as ordered changes over a copy of the snapshot

- Status: accepted
- Date: 2026-11-23
- Milestone: M1 (forecast engine)
- Requirements: FLT-SIM-01, 02, 03, 05

## Context

A scenario is "a list of changes applied to a copy of real data at calculation time; the same
engine runs on both" (PRD 2.6). Scenarios must never change real data (invariant 5), saved ones
re-run against current data, and references to deleted items are flagged (SIM-05).

## Decisions

1. **`ScenarioChange` is a closed union of the SIM-01 types**, stored as the `changes` JSONB and
   validated by a Zod schema at the API (to come with the scenario endpoints).
2. **`applyScenario` returns a new snapshot**; the input is never mutated (a property test runs it
   on a deep-frozen snapshot). Changes apply in order, so a later change wins.
3. **Delay, skip and removing one occurrence become occurrence records** (late, skipped, missed),
   merged over any real record for that occurrence. The engine has one code path for "what
   happened to this occurrence", real or hypothetical.
4. **Stale changes are reported with their index and not applied**: an unknown rule, account or
   commitment, or a date the rule's schedule doesn't produce.
5. **The verdict (SIM-03) is judged on the Cautious forecast against the scenario's buffer** (D1):
   not affordable below the buffer, with the first day below it; "close" when the lowest point is
   under 120% of the buffer (integer arithmetic); otherwise affordable.
6. **Deltas are scenario minus real** for Safe-to-Spend, the lowest point and each milestone.
   A mode change moves the scenario's chart only; Safe-to-Spend stays Cautious.

## Consequences

- Added rules get ids `scenario-<index>`, which applying to real data (SIM-04) must replace with
  real ids. Apply is a server operation built with the scenario endpoints.
- "Change recurring amount" applies to the whole rule; a price change from a date is EXP-04
  (Should) and is not modelled yet.
