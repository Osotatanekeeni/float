import "server-only";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { listScenarios } from "@/db/repos/scenarios";
import { loadSnapshot } from "@/db/repos/snapshot";

/** The what-if screen's data in one transaction: the snapshot and the saved scenarios. */
export async function loadWhatIfPage(userId: string) {
  return withUser(getAppDb(), userId, async (tx) => ({ snapshot: await loadSnapshot(tx, userId), scenarios: await listScenarios(tx, userId) }));
}
