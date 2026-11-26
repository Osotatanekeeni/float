import { and, desc, eq } from "drizzle-orm";
import type { ScenarioChange } from "@float/engine";
import type { Tx } from "@/db/client";
import { scenarios } from "@/db/schema";

export interface SavedScenario {
  id: string;
  name: string;
  changes: ScenarioChange[];
  createdAt: Date;
}

export async function listScenarios(tx: Tx, userId: string): Promise<SavedScenario[]> {
  const rows = await tx.select().from(scenarios).where(eq(scenarios.userId, userId)).orderBy(desc(scenarios.createdAt)).limit(100);
  return rows.map((r) => ({ id: r.id, name: r.name, changes: r.changes as ScenarioChange[], createdAt: r.createdAt }));
}

export async function saveScenario(tx: Tx, userId: string, input: { name: string; changes: ScenarioChange[] }, id?: string) {
  if (id) {
    const [row] = await tx
      .update(scenarios)
      .set({ name: input.name, changes: input.changes })
      .where(and(eq(scenarios.id, id), eq(scenarios.userId, userId)))
      .returning({ id: scenarios.id });
    return row?.id;
  }
  const [row] = await tx.insert(scenarios).values({ userId, name: input.name, changes: input.changes }).returning({ id: scenarios.id });
  return row.id;
}

export async function deleteScenario(tx: Tx, userId: string, id: string) {
  const rows = await tx.delete(scenarios).where(and(eq(scenarios.id, id), eq(scenarios.userId, userId))).returning({ id: scenarios.id });
  return rows.length > 0;
}
