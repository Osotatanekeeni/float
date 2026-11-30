import { z } from "zod";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { deleteUser } from "@/db/repos/account-data";
import { apiError } from "@/lib/api-error";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson } from "@/server/http";

const confirmSchema = z.object({ confirm: z.literal("DELETE") });

/** DELETE /api/account: removes the user and everything they own, after a typed confirmation. */
export const DELETE = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  if (!confirmSchema.safeParse(body).success) {
    return apiError(422, "validation_failed", "Type DELETE to confirm", { fields: { confirm: "Type DELETE to confirm" }, requestId: request.headers.get("x-request-id") ?? undefined });
  }
  const deleted = await withUser(getAppDb(), userId, (tx) => deleteUser(tx, userId));
  if (!deleted) return apiError(404, "not_found", "Account not found");
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
});
