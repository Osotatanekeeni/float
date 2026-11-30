import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { importsApi } from "@/server/imports-api";

export const POST = withAuth(async (request, { userId, params }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  const { id } = await params;
  return respond(await importsApi(getAppDb()).preview(userId, String(id), body), request);
});
