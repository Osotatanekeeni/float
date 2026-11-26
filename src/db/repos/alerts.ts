import { and, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { alerts } from "@/db/schema";
import type { BufferCrossing } from "@/lib/alerts/buffer-crossings";

export interface AlertRow {
  id: string;
  kind: string;
  data: BufferCrossing;
  createdAt: Date;
}

/** Records each crossing once, however often it is detected (FLT-FCT-06: once per crossing date). */
export async function recordCrossings(tx: Tx, userId: string, crossings: BufferCrossing[]) {
  for (const c of crossings) {
    await tx.execute(sql`
      insert into alerts (user_id, kind, data)
      select ${userId}, 'buffer', ${JSON.stringify(c)}::jsonb
      where not exists (select 1 from alerts where user_id = ${userId} and kind = 'buffer' and data->>'date' = ${c.date})`);
  }
}

/** Open buffer alerts whose crossing is still in the forecast (a dip that went away is not shown). */
export async function openAlerts(tx: Tx, userId: string, stillCrossing: string[]): Promise<AlertRow[]> {
  if (!stillCrossing.length) return [];
  const rows = await tx
    .select({ id: alerts.id, kind: alerts.kind, data: alerts.data, createdAt: alerts.createdAt })
    .from(alerts)
    .where(and(eq(alerts.userId, userId), eq(alerts.kind, "buffer"), isNull(alerts.dismissedAt), sql`${alerts.data}->>'date' in (${sql.join(stillCrossing.map((d) => sql`${d}`), sql`, `)})`));
  return rows as AlertRow[];
}

export async function dismissAlert(tx: Tx, userId: string, id: string) {
  const rows = await tx.update(alerts).set({ dismissedAt: sql`now()` }).where(and(eq(alerts.id, id), eq(alerts.userId, userId))).returning({ id: alerts.id });
  return rows.length > 0;
}
