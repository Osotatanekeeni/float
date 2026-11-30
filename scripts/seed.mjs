// pnpm db:seed [--reset]
// Creates the "Tolu" demo profile (CLAUDE.md) on the owner connection, like Auth.js and the dev sign-in.
// Idempotent: a second run reports that it is already seeded; --reset rebuilds Tolu's accounts.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { buildToluSeed } from "../src/db/seed/tolu.ts";

const fromIcal = (value) => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;

/** start_date and end_date from the stored rrule text (DTSTART, and UNTIL when there is one). */
function scheduleDates(rrule) {
  const start = fromIcal(/DTSTART;VALUE=DATE:(\d{8})/.exec(rrule)[1]);
  const until = /UNTIL=(\d{8})/.exec(rrule);
  return [start, until ? fromIcal(until[1]) : null];
}

async function seedPlan(client, userId, seed, accountIds) {
  const ruleIds = {};
  for (const [index, rule] of seed.incomes.entries()) {
    const { rows } = await client.query(
      `INSERT INTO income_sources (user_id, name, account_id, amount_minor, rrule, start_date, end_date, certainty, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + $9 * interval '1 millisecond') RETURNING id`,
      [userId, rule.name, accountIds[rule.account], rule.amountMinor, rule.rrule, ...scheduleDates(rule.rrule), rule.certainty, index],
    );
    ruleIds[`income:${rule.key}`] = rows[0].id;
  }
  for (const [index, rule] of seed.expenses.entries()) {
    const { rows } = await client.query(
      `INSERT INTO expense_rules (user_id, name, account_id, amount_minor, kind, category, rrule, start_date, end_date, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + $10 * interval '1 millisecond') RETURNING id`,
      [userId, rule.name, accountIds[rule.account], rule.amountMinor, rule.kind, rule.category, rule.rrule, ...scheduleDates(rule.rrule), index],
    );
    ruleIds[`expense:${rule.key}`] = rows[0].id;
  }
  for (const c of seed.commitments) {
    const { rows } = await client.query(
      "INSERT INTO commitments (user_id, name, target_minor, target_date, linked_expense_rule_id) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [userId, c.name, c.targetMinor, c.targetDate, ruleIds[`expense:${c.linkedExpense}`]],
    );
    for (const r of c.reservations) {
      await client.query("INSERT INTO reservations (user_id, commitment_id, account_id, amount_minor) VALUES ($1, $2, $3, $4)", [userId, rows[0].id, accountIds[r.account], r.amountMinor]);
    }
  }
  for (const o of seed.occurrences) {
    await client.query(
      "INSERT INTO occurrences (user_id, rule_type, rule_id, scheduled_date, status, actual_date) VALUES ($1, $2, $3, $4, $5, $6)",
      [userId, o.ruleType, ruleIds[`${o.ruleType}:${o.rule}`], o.scheduledDate, o.status, o.actualDate],
    );
  }
  for (const r of seed.rates) {
    await client.query(
      "INSERT INTO fx_rates (user_id, from_currency, to_currency, rate, effective_date, source_note) VALUES ($1, $2, $3, $4, $5, $6)",
      [userId, r.from, r.to, r.rate, r.effectiveDate, r.sourceNote],
    );
  }
  const ids = { ...ruleIds, ...Object.fromEntries(Object.entries(accountIds).map(([k, v]) => [`account:${k}`, v])) };
  for (const scenario of seed.scenarios) {
    const changes = JSON.parse(JSON.stringify(scenario.changes).replace(/"@([a-z]+:[a-z-]+)"/g, (_, key) => JSON.stringify(ids[key])));
    await client.query("INSERT INTO scenarios (user_id, name, changes) VALUES ($1, $2, $3)", [userId, scenario.name, JSON.stringify(changes)]);
  }
}

export async function seedTolu(pool, today, { reset = false } = {}) {
  const seed = buildToluSeed(today);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: users } = await client.query(
      `INSERT INTO users (email, name, email_verified, buffer_minor, timezone, base_currency) VALUES ($1, $2, now(), $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, buffer_minor = EXCLUDED.buffer_minor,
         timezone = EXCLUDED.timezone, base_currency = EXCLUDED.base_currency RETURNING id`,
      [seed.user.email, seed.user.name, seed.user.bufferMinor, seed.user.timezone, seed.user.baseCurrency],
    );
    const userId = users[0].id;
    const { rows: existing } = await client.query("SELECT 1 FROM accounts WHERE user_id = $1 LIMIT 1", [userId]);
    if (existing.length > 0 && !reset) {
      const counts = await client.query(
        "SELECT (SELECT count(*) FROM accounts WHERE user_id = $1)::int AS a, (SELECT count(*) FROM transactions WHERE user_id = $1)::int AS t",
        [userId],
      );
      await client.query("COMMIT");
      return { status: "already_seeded", userId, accounts: counts.rows[0].a, transactions: counts.rows[0].t };
    }
    if (reset) {
      // Children first: rules, commitments and reservations point at accounts without cascading.
      for (const table of ["scenarios", "occurrences", "commitments", "expense_rules", "income_sources", "fx_rates", "accounts"]) {
        await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId]);
      }
    }

    const accountIds = {};
    const groups = new Map();
    let transactions = 0;
    for (const [index, account] of seed.accounts.entries()) {
      // One transaction means one now(); staggering created_at keeps the list order stable.
      const { rows } = await client.query(
        `INSERT INTO accounts (user_id, name, type, currency, include_in_forecast, created_at)
         VALUES ($1, $2, $3, $4, $5, now() + $6 * interval '1 millisecond') RETURNING id`,
        [userId, account.name, account.type, account.currency, account.includeInForecast, index],
      );
      accountIds[account.key] = rows[0].id;
      for (const t of account.transactions) {
        let group = null;
        if (t.transferKey) {
          if (!groups.has(t.transferKey)) groups.set(t.transferKey, randomUUID());
          group = groups.get(t.transferKey);
        }
        await client.query(
          `INSERT INTO transactions (user_id, account_id, date, amount_minor, kind, description, transfer_group_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [userId, rows[0].id, t.date, t.amountMinor, t.kind, t.description, group],
        );
        transactions += 1;
      }
    }
    await seedPlan(client, userId, seed, accountIds);
    await client.query("COMMIT");
    return { status: "seeded", userId, accounts: seed.accounts.length, transactions };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  if (process.env.NODE_ENV === "production" || process.env.NEON_BRANCH === "main") {
    console.error("Refusing to seed production data.");
    process.exit(1);
  }
  const url = (process.env.DATABASE_URL_UNPOOLED ?? "").replace(/sslmode=(require|prefer|verify-ca)/, "sslmode=verify-full");
  if (!url) {
    console.error("DATABASE_URL_UNPOOLED is not set.");
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const today = new Date().toISOString().slice(0, 10);
  seedTolu(pool, today, { reset: process.argv.includes("--reset") })
    .then((r) => console.log(`${r.status}: ${r.accounts} accounts, ${r.transactions} transactions for Tolu`))
    .catch((e) => {
      console.error("Seeding failed:", e instanceof Error ? e.message : e);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
