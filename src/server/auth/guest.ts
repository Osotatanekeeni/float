import { randomUUID } from "node:crypto";
import { and, like, lt, sql } from "drizzle-orm";
import { scheduleFromRRule, todayIn } from "@float/engine";
import type { Db } from "@/db/client";
import { scheduleColumns } from "@/db/repos/rules";
import { accounts, commitments, expenseRules, fxRates, incomeSources, occurrences, reservations, scenarios, sessions, transactions, users } from "@/db/schema";
import { buildToluSeed } from "@/db/seed/tolu";

// Each guest gets a private copy of Tolu (D3: a guest demo profile needs no sign-up), so one visitor's
// edits or applied scenarios never change what the next one sees. Reserved .test domain: never mailable.
const GUEST_DOMAIN = "guest.float.test";
const GUEST_TTL_HOURS = 24;

/** Creates a fresh Tolu for this visitor and a session for it. Owner connection, like Auth.js. */
export async function createGuestSession(db: Db, now: Date) {
  const today = todayIn("Africa/Lagos", now);
  const seed = buildToluSeed(today);
  const token = randomUUID();
  const expires = new Date(now.getTime() + GUEST_TTL_HOURS * 3600 * 1000);

  await db.transaction(async (tx) => {
    // Old guests are removed as new ones arrive; their data goes with them by cascade.
    await tx.delete(users).where(and(like(users.email, `%@${GUEST_DOMAIN}`), lt(users.createdAt, sql`now() - make_interval(hours => ${GUEST_TTL_HOURS})`)));

    const [user] = await tx
      .insert(users)
      .values({ email: `guest-${randomUUID()}@${GUEST_DOMAIN}`, name: "Tolu (demo)", emailVerified: now, bufferMinor: seed.user.bufferMinor, timezone: seed.user.timezone, baseCurrency: seed.user.baseCurrency })
      .returning({ id: users.id });
    const userId = user.id;

    const accountIds: Record<string, string> = {};
    const groups = new Map<string, string>(); // transfer legs sit in different accounts but share one group
    for (const [index, account] of seed.accounts.entries()) {
      const [row] = await tx
        .insert(accounts)
        .values({ userId, name: account.name, type: account.type, currency: account.currency, includeInForecast: account.includeInForecast, createdAt: new Date(now.getTime() + index) })
        .returning({ id: accounts.id });
      accountIds[account.key] = row.id;
      const rows = account.transactions.map((t) => {
        if (t.transferKey && !groups.has(t.transferKey)) groups.set(t.transferKey, randomUUID());
        return { userId, accountId: row.id, date: t.date, amountMinor: t.amountMinor, kind: t.kind, description: t.description, transferGroupId: t.transferKey ? groups.get(t.transferKey)! : null };
      });
      if (rows.length) await tx.insert(transactions).values(rows);
    }
    const ruleIds: Record<string, string> = {};
    for (const [index, rule] of seed.incomes.entries()) {
      const [row] = await tx
        .insert(incomeSources)
        .values({ userId, name: rule.name, accountId: accountIds[rule.account], amountMinor: rule.amountMinor, certainty: rule.certainty, ...scheduleColumns(scheduleFromRRule(rule.rrule)), createdAt: new Date(now.getTime() + index) })
        .returning({ id: incomeSources.id });
      ruleIds[`income:${rule.key}`] = row.id;
    }
    for (const [index, rule] of seed.expenses.entries()) {
      const [row] = await tx
        .insert(expenseRules)
        .values({ userId, name: rule.name, accountId: accountIds[rule.account], amountMinor: rule.amountMinor, kind: rule.kind, category: rule.category, ...scheduleColumns(scheduleFromRRule(rule.rrule)), createdAt: new Date(now.getTime() + index) })
        .returning({ id: expenseRules.id });
      ruleIds[`expense:${rule.key}`] = row.id;
    }
    for (const c of seed.commitments) {
      const [row] = await tx
        .insert(commitments)
        .values({ userId, name: c.name, targetMinor: c.targetMinor, targetDate: c.targetDate, linkedExpenseRuleId: ruleIds[`expense:${c.linkedExpense}`] })
        .returning({ id: commitments.id });
      for (const r of c.reservations) await tx.insert(reservations).values({ userId, commitmentId: row.id, accountId: accountIds[r.account], amountMinor: r.amountMinor });
    }
    for (const o of seed.occurrences) {
      await tx.insert(occurrences).values({ userId, ruleType: o.ruleType, ruleId: ruleIds[`${o.ruleType}:${o.rule}`], scheduledDate: o.scheduledDate, status: o.status, actualDate: o.actualDate });
    }
    for (const r of seed.rates) {
      await tx.insert(fxRates).values({ userId, fromCurrency: r.from, toCurrency: r.to, rate: r.rate, effectiveDate: r.effectiveDate, sourceNote: r.sourceNote });
    }
    const ids: Record<string, string> = { ...ruleIds, ...Object.fromEntries(Object.entries(accountIds).map(([k, v]) => [`account:${k}`, v])) };
    for (const s of seed.scenarios) {
      const changes = JSON.parse(JSON.stringify(s.changes).replace(/"@([a-z]+:[a-z-]+)"/g, (_, key: string) => JSON.stringify(ids[key])));
      await tx.insert(scenarios).values({ userId, name: s.name, changes });
    }
    await tx.insert(sessions).values({ sessionToken: token, userId, expires });
  });
  return { token, expires };
}
