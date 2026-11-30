import "server-only";
import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { getAdminDb } from "@/db/admin";
import { getAppDb } from "@/db/app";
import { alertsApi } from "@/server/alerts-api";
import { deliverPendingAlerts } from "@/server/alerts/deliver";

/** Constant-time check of the job secret sent as "Authorization: Bearer <JOBS_SECRET>". */
export function isJobAuthorised(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The daily alerts run (FLT-FCT-06): for every user with an account, record new buffer crossings and
 * send what hasn't been sent. Listing users needs the owner connection (jobs may use it, ADR 0003); each
 * user's work then runs as that user, under row-level security. Returns counts only, never data.
 */
export async function runAlertsJob() {
  const users = await getAdminDb().execute<{ id: string }>(sql`select distinct user_id as id from accounts`);
  let checked = 0;
  let sent = 0;
  let failed = 0;
  for (const { id } of users.rows) {
    try {
      await alertsApi(getAppDb()).check(id);
      sent += (await deliverPendingAlerts(getAppDb(), id)).sent;
      checked += 1;
    } catch {
      failed += 1;
    }
  }
  return { checked, sent, failed };
}
