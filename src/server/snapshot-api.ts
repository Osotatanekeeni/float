import { withUser, type Db } from "@/db/client";
import { loadSnapshot } from "@/db/repos/snapshot";
import type { Snapshot } from "@/lib/snapshot/types";
import { fail, type ApiResult } from "@/server/api-helpers";

/** GET /api/snapshot: one transaction, one statement. */
export function snapshotApi(db: Db) {
  return {
    async load(userId: string): Promise<Snapshot | undefined> {
      const snapshot = await withUser(db, userId, (tx) => loadSnapshot(tx, userId));
      return snapshot && { asOf: new Date().toISOString(), ...snapshot };
    },

    async get(userId: string): Promise<ApiResult> {
      const snapshot = await this.load(userId);
      return snapshot ? { status: 200, body: snapshot } : fail(404, "not_found", "Profile not found");
    },
  };
}
