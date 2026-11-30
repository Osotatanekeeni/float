import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { occurrencesApi } from "@/server/occurrences-api";

export const PATCH = withAuth(async (request, { userId, params }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await occurrencesApi(getAppDb()).mark(userId, await params, body), request);
});
