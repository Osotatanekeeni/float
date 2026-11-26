import "server-only";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { listCommitments } from "@/db/repos/commitments";
import { loadSnapshot } from "@/db/repos/snapshot";

/** The commitments screens' data in one transaction: the snapshot (accounts, expenses) and the commitments. */
export async function loadCommitmentsPage(userId: string) {
  return withUser(getAppDb(), userId, async (tx) => ({ snapshot: await loadSnapshot(tx, userId), commitments: await listCommitments(tx, userId) }));
}
