import "server-only";
import webpush from "web-push";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Where tapping the notification opens. */
  url: string;
  /** Same tag replaces an earlier notification instead of stacking. */
  tag?: string;
}

type PushEnv = { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string };

export const isPushConfigured = (env: PushEnv) => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);

/**
 * Sends one message to each device. Returns endpoints the push service says are gone (404 or 410), so
 * the caller can delete them. Other failures are counted, never thrown: one bad device mustn't stop the rest.
 */
export async function sendPush(env: PushEnv, targets: PushTarget[], message: PushMessage): Promise<{ delivered: number; gone: string[]; failed: number }> {
  if (!isPushConfigured(env) || !targets.length) return { delivered: 0, gone: [], failed: 0 };
  const options = { vapidDetails: { subject: env.VAPID_SUBJECT!, publicKey: env.VAPID_PUBLIC_KEY!, privateKey: env.VAPID_PRIVATE_KEY! }, TTL: 24 * 3600 };
  const results = await Promise.allSettled(
    targets.map((t) => webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, JSON.stringify(message), options)),
  );
  const gone: string[] = [];
  let failed = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") return;
    const code = (r.reason as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) gone.push(targets[i].endpoint);
    else failed += 1;
  });
  return { delivered: results.length - gone.length - failed, gone, failed };
}
