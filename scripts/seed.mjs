// pnpm db:seed [--reset]
// Creates the "Tolu" demo profile (CLAUDE.md) on the owner connection, like Auth.js and the dev sign-in.
// Idempotent: a second run reports that it is already seeded; --reset rebuilds Tolu's accounts.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { buildToluSeed } from "../src/db/seed/tolu.ts";

export async function seedTolu(pool, today, { reset = false } = {}) {
  const seed = buildToluSeed(today);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: users } = await client.query(
      `INSERT INTO users (email, name, email_verified) VALUES ($1, $2, now())
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [seed.user.email, seed.user.name],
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
    if (reset) await client.query("DELETE FROM accounts WHERE user_id = $1", [userId]);

    const groups = new Map();
    let transactions = 0;
    for (const [index, account] of seed.accounts.entries()) {
      // One transaction means one now(); staggering created_at keeps the list order stable.
      const { rows } = await client.query(
        "INSERT INTO accounts (user_id, name, type, currency, created_at) VALUES ($1, $2, $3, $4, now() + $5 * interval '1 millisecond') RETURNING id",
        [userId, account.name, account.type, account.currency, index],
      );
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
