import "server-only";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { listRates } from "@/db/repos/settings";
import { loadSnapshot } from "@/db/repos/snapshot";
import { getProfile } from "@/server/users";

/** The settings screen's data in one transaction. */
export async function loadSettingsPage(userId: string) {
  return withUser(getAppDb(), userId, async (tx) => ({
    snapshot: await loadSnapshot(tx, userId),
    rates: await listRates(tx, userId),
    profile: await getProfile(tx, userId),
  }));
}
