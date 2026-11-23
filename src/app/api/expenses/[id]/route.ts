import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { rulesApi } from "@/server/rules-api";

export const PATCH = withAuth(async (request, { userId, params }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  const { id } = await params;
  return respond(await rulesApi(getAppDb(), "expense").patch(userId, String(id), body), request);
});

export const DELETE = withAuth(async (request, { userId, params }) => {
  const { id } = await params;
  return respond(await rulesApi(getAppDb(), "expense").remove(userId, String(id)), request);
});
