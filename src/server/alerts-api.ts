import { withUser, type Db } from "@/db/client";
import { dismissAlert, openAlerts, recordCrossings } from "@/db/repos/alerts";
import { loadSnapshot } from "@/db/repos/snapshot";
import { bufferCrossings } from "@/lib/alerts/buffer-crossings";
import { fail, isUuid, type ApiResult } from "@/server/api-helpers";

/**
 * Buffer alerts (FLT-FCT-06). check() is what the daily job will call per user; today it also runs when
 * home loads, so alerts appear in the app before push and email delivery exist. One transaction.
 */
export function alertsApi(db: Db) {
  return {
    async check(userId: string) {
      return withUser(db, userId, async (tx) => {
        const snapshot = await loadSnapshot(tx, userId);
        if (!snapshot) return [];
        const crossings = bufferCrossings({ asOf: new Date().toISOString(), ...snapshot });
        await recordCrossings(tx, userId, crossings);
        return openAlerts(tx, userId, crossings.map((c) => c.date));
      });
    },
    async dismiss(userId: string, id: string): Promise<ApiResult> {
      if (!isUuid(id)) return fail(404, "not_found", "Alert not found");
      const done = await withUser(db, userId, (tx) => dismissAlert(tx, userId, id));
      return done ? { status: 200, body: { id, dismissed: true } } : fail(404, "not_found", "Alert not found");
    },
  };
}
