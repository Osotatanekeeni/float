import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { pushApi } from "@/server/push-api";

export const POST = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await pushApi(getAppDb()).subscribe(userId, body), request);
});

export const DELETE = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await pushApi(getAppDb()).unsubscribe(userId, body), request);
});
