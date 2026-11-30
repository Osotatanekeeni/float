import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { withUser, type Db } from "@/db/client";
import { listSubscriptions, removeEndpoints } from "@/db/repos/push";
import { alerts } from "@/db/schema";
import type { BufferCrossing } from "@/lib/alerts/buffer-crossings";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import { createLazyMailer } from "@/server/email/mailer";
import { isPushConfigured, sendPush } from "@/server/push/push";
import { getProfile } from "@/server/users";

/**
 * Sends each buffer alert that hasn't been sent yet (FLT-FCT-06): by Web Push to every device that turned
 * notifications on, or by email when there are none. The network calls happen outside the transaction;
 * a second one marks what was sent, so an alert goes out once.
 */
export async function deliverPendingAlerts(db: Db, userId: string, env: Record<string, string | undefined> = process.env) {
  const pending = await withUser(db, userId, async (tx) => ({
    profile: await getProfile(tx, userId),
    subscriptions: await listSubscriptions(tx, userId),
    alerts: await tx
      .select({ id: alerts.id, data: alerts.data })
      .from(alerts)
      .where(and(eq(alerts.userId, userId), eq(alerts.kind, "buffer"), isNull(alerts.sentAt), isNull(alerts.dismissedAt))),
  }));
  if (!pending.profile || pending.alerts.length === 0) return { sent: 0 };

  const sent: string[] = [];
  const gone = new Set<string>();
  const usePush = isPushConfigured(env) && pending.subscriptions.length > 0;
  for (const alert of pending.alerts) {
    const c = alert.data as BufferCrossing;
    const money = (m: number) => formatMoney(m, c.currency);
    const body = `Projected to drop below your ${money(c.bufferMinor)} buffer on ${formatDay(c.date)}, reaching ${money(c.lowestMinor)} on ${formatDay(c.lowestDate)}.`;
    try {
      if (usePush) {
        const live = pending.subscriptions.filter((s) => !gone.has(s.endpoint));
        const result = await sendPush(env, live, { title: "Float: below your buffer", body, url: "/timeline", tag: `buffer-${c.date}` });
        result.gone.forEach((e) => gone.add(e));
        if (result.delivered > 0) sent.push(alert.id);
      } else {
        await createLazyMailer(env).send({
          to: pending.profile.email,
          subject: `Float: below your buffer on ${formatDay(c.date)}`,
          text: `${body}\n\nOpen Float to see what's coming up and test a change before you spend.\n\nThis is an estimate based on your data, not financial advice.`,
        });
        sent.push(alert.id);
      }
    } catch {
      // Left unsent; the next run tries again. No personal data goes to the logs.
    }
  }

  await withUser(db, userId, async (tx) => {
    await removeEndpoints(tx, userId, [...gone]);
    if (sent.length) await tx.update(alerts).set({ sentAt: sql`now()` }).where(and(eq(alerts.userId, userId), sql`${alerts.id} in (${sql.join(sent.map((id) => sql`${id}::uuid`), sql`, `)})`));
  });
  return { sent: sent.length };
}
