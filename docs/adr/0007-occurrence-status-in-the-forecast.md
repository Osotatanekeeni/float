# ADR 0007: Occurrence status in the forecast

- Status: accepted
- Date: 2026-11-23
- Milestone: M1 (forecast engine)
- Requirements: FLT-INC-03, 04, 06, FLT-EXP-02

## Context

Rules say what is expected; occurrence records say what happened to one dated instance (PRD 5).
Records are created lazily, so most occurrences have none. The forecast must drop settled items,
move late ones, keep unpaid bills on today, and downgrade income that hasn't arrived.

## Decisions

1. **Settled occurrences leave the forecast.** Received and paid create transactions, which are
   already in the account balance, so counting them again would double count. Missed and skipped
   are removed too (FLT-INC-04, EXP-02).
2. **Late moves the occurrence to its new date**, even when its original date is outside the
   window. A new date past the 90-day horizon drops it off the timeline.
3. **Anything still open before today sits on today as overdue.** Expenses stay counted in every
   mode (EXP-02). Income becomes uncertain, so only Optimistic counts it (INC-06), whatever
   certainty it had.
4. **Overdue look-back is 30 days and never before the rule's `trackedFrom` date.** Without a
   bound, a daily rule entered with a start date years ago would put hundreds of overdue items on
   today. A rule with no `trackedFrom` has no look-back. The server passes the rule's creation date.
5. **Records are validated, not trusted**: the status must suit the rule type, a new date goes with
   late only, amount overrides keep the rule's currency, certainty is income only, and one record
   per occurrence. Records for dates the schedule doesn't produce, or rules that no longer exist
   (a scenario can remove a rule), are ignored.

## Consequences

- Timeline entries carry `scheduledDate` (the key for recording what happened) and a `status` of
  `late` or `overdue`, so the UI can flag them with an icon and label, not colour alone.
- A one-time payment received in two parts (PRD edge case) needs a partial-receipt model; not yet
  covered.
