import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { pushSubscriptions } from "@/db/schema";

export async function saveSubscription(tx: Tx, userId: string, sub: { endpoint: string; p256dh: string; auth: string }) {
  // An endpoint belongs to one browser; if someone else signs in on it, it moves to them.
  await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, sub.endpoint));
  await tx.insert(pushSubscriptions).values({ userId, ...sub });
}

export async function removeSubscription(tx: Tx, userId: string, endpoint: string) {
  await tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function listSubscriptions(tx: Tx, userId: string) {
  return tx.select({ endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
}

export async function removeEndpoints(tx: Tx, userId: string, endpoints: string[]) {
  if (!endpoints.length) return;
  await tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), inArray(pushSubscriptions.endpoint, endpoints)));
}
