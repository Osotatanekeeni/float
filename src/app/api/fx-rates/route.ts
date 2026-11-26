import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { settingsApi } from "@/server/settings-api";

export const GET = withAuth(async (request, { userId }) => respond(await settingsApi(getAppDb()).listRates(userId), request));

export const POST = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await settingsApi(getAppDb()).addRate(userId, body), request);
});
