import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { logger } from "@/lib/logger";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// pg currently treats sslmode require, prefer and verify-ca as verify-full and warns that this will change.
// Saying verify-full keeps today's behaviour (certificates are verified) and survives the pg 9 change.
export function normalizeConnectionString(connectionString: string): string {
  return connectionString.replace(/sslmode=(require|prefer|verify-ca)(?=&|$)/, "sslmode=verify-full");
}

export function createDb(connectionString: string, options: { max?: number } = {}) {
  const pool = new Pool({
    connectionString: normalizeConnectionString(connectionString),
    max: options.max ?? 5,
    keepAlive: true,
    // Neon drops idle connections (and suspends idle computes); reusing one fails the next query with
    // ECONNRESET, which hung sign-in checks in e2e. Closing ours after 5s means we reconnect instead.
    idleTimeoutMillis: 5_000,
  });
  // Neon closes idle connections. pg reports that as an 'error' event on the pool; with no listener it becomes an
  // uncaught exception that fails whichever request is running. The pool discards the dead client and reconnects.
  pool.on("error", (error: Error & { code?: string }) => {
    logger.warn({ code: error.code ?? "unknown" }, "idle database connection error; the pool will reconnect");
  });
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs `fn` as one user, in one transaction. This is the only way application code reaches user data.
 *
 * The pooled connection is shared between requests, so the user id is set with a transaction-local
 * set_config (reverts at commit or rollback; a session-level SET would leak to the next request), and
 * the transaction drops to float_app, a role that cannot bypass row-level security. The default owner
 * role can, which would make the policies a no-op.
 */
export async function withUser<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID.test(userId)) throw new Error("Invalid user id");
  return db.transaction(async (tx) => {
    // One statement, so the prologue costs a single round trip. The id was validated as a UUID above, which
    // is what makes inlining it safe: SET ROLE cannot take a bind parameter.
    await tx.execute(sql.raw(`select set_config('app.user_id', '${userId.toLowerCase()}', true); set local role float_app`));
    return fn(tx);
  });
}
