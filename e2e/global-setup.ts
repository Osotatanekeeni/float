import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import setupDatabase from "../src/db/test/global-setup";
import { withRetries } from "../src/db/test/retry";

export const SESSION_COOKIE = "__Secure-authjs.session-token";

// Resets the Neon test branch, then signs in a seeded user by writing a real session row, so the tests
// exercise the app's actual session check instead of a bypass.
export default async function globalSetup() {
  await setupDatabase();

  const token = randomUUID();
  // Retried on a dropped connection; the user row is upserted so a retry cannot collide with a half-finished try.
  await withRetries(async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL_UNPOOLED, keepAlive: true });
    pool.on("error", () => {});
    try {
      const { rows } = await pool.query<{ id: string }>(
        "INSERT INTO users (email) VALUES ('e2e@example.test') ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id",
      );
      await pool.query("INSERT INTO sessions (session_token, user_id, expires) VALUES ($1, $2, now() + interval '1 day') ON CONFLICT (session_token) DO NOTHING", [token, rows[0].id]);
    } finally {
      await pool.end().catch(() => {});
    }
  });

  await mkdir("e2e/.auth", { recursive: true });
  await writeFile(
    "e2e/.auth/state.json",
    JSON.stringify({
      cookies: [{ name: SESSION_COOKIE, value: token, domain: "localhost", path: "/", httpOnly: true, secure: true, sameSite: "Lax", expires: -1 }],
      origins: [],
    }),
  );
}
