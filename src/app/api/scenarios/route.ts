import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { scenariosApi } from "@/server/scenarios-api";

export const GET = withAuth(async (request, { userId }) => respond(await scenariosApi(getAppDb()).list(userId), request));

export const POST = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await scenariosApi(getAppDb()).create(userId, body), request);
});
