import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { scenariosApi } from "@/server/scenarios-api";

export const PATCH = withAuth(async (request, { userId, params }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  const { id } = await params;
  return respond(await scenariosApi(getAppDb()).update(userId, String(id), body), request);
});

export const DELETE = withAuth(async (request, { userId, params }) => {
  const { id } = await params;
  return respond(await scenariosApi(getAppDb()).remove(userId, String(id)), request);
});
