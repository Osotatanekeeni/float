import { withUser, type Db } from "@/db/client";
import { listSubscriptions, removeEndpoints, removeSubscription, saveSubscription } from "@/db/repos/push";
import { pushSubscriptionSchema, unsubscribeSchema } from "@/lib/schemas/push";
import { fail, parseBody, type ApiResult } from "@/server/api-helpers";
import { isPushConfigured, sendPush } from "@/server/push/push";

/** /api/push/subscription and /api/push/test. One transaction per call. */
export function pushApi(db: Db, env: Record<string, string | undefined> = process.env) {
  return {
    async subscribe(userId: string, input: unknown): Promise<ApiResult> {
      if (!isPushConfigured(env)) return fail(503, "push_unavailable", "Notifications aren't set up on this server");
      const p = parseBody(pushSubscriptionSchema, input);
      if (!p.ok) return p.result;
      await withUser(db, userId, (tx) => saveSubscription(tx, userId, { endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth }));
      return { status: 201, body: { subscribed: true } };
    },
    async unsubscribe(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(unsubscribeSchema, input);
      if (!p.ok) return p.result;
      await withUser(db, userId, (tx) => removeSubscription(tx, userId, p.data.endpoint));
      return { status: 204, body: null };
    },
    async test(userId: string): Promise<ApiResult> {
      const targets = await withUser(db, userId, (tx) => listSubscriptions(tx, userId));
      if (!targets.length) return fail(409, "not_subscribed", "Turn notifications on first");
      const result = await sendPush(env, targets, { title: "Float notifications are on", body: "You'll hear from Float when you're projected to drop below your buffer.", url: "/home", tag: "test" });
      if (result.gone.length) await withUser(db, userId, (tx) => removeEndpoints(tx, userId, result.gone));
      return result.delivered ? { status: 200, body: result } : fail(502, "push_failed", "The notification couldn't be delivered. Try turning notifications off and on again.");
    },
  };
}
