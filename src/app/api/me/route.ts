import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { apiError } from "@/lib/api-error";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { settingsApi } from "@/server/settings-api";
import { getProfile } from "@/server/users";

export const GET = withAuth(async (_request, { userId }) => {
  const profile = await withUser(getAppDb(), userId, (tx) => getProfile(tx, userId));
  if (!profile) return apiError(404, "not_found", "Profile not found");
  return Response.json(profile, { headers: { "cache-control": "no-store" } });
});

export const PATCH = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await settingsApi(getAppDb()).update(userId, body), request);
});
