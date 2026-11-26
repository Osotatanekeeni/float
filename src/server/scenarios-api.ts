import { withUser, type Db } from "@/db/client";
import { deleteScenario, listScenarios, saveScenario } from "@/db/repos/scenarios";
import { saveScenarioSchema } from "@/lib/schemas/scenarios";
import { fail, isUuid, parseBody, type ApiResult } from "@/server/api-helpers";

const notFound = () => fail(404, "not_found", "Scenario not found");

/** /api/scenarios (SIM-01, 05). Saving never touches real data (invariant 5). One transaction per call. */
export function scenariosApi(db: Db) {
  return {
    async list(userId: string): Promise<ApiResult> {
      const items = await withUser(db, userId, (tx) => listScenarios(tx, userId));
      return { status: 200, body: { items, nextCursor: null } };
    },
    async create(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(saveScenarioSchema, input);
      if (!p.ok) return p.result;
      const id = await withUser(db, userId, (tx) => saveScenario(tx, userId, p.data));
      return { status: 201, body: { id, ...p.data } };
    },
    async update(userId: string, id: string, input: unknown): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const p = parseBody(saveScenarioSchema, input);
      if (!p.ok) return p.result;
      const saved = await withUser(db, userId, (tx) => saveScenario(tx, userId, p.data, id));
      return saved ? { status: 200, body: { id, ...p.data } } : notFound();
    },
    async remove(userId: string, id: string): Promise<ApiResult> {
      if (!isUuid(id)) return notFound();
      const removed = await withUser(db, userId, (tx) => deleteScenario(tx, userId, id));
      return removed ? { status: 204, body: null } : notFound();
    },
  };
}
