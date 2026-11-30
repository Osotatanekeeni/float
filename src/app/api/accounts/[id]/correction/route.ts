import { getAppDb } from "@/db/app";
import { accountsApi } from "@/server/accounts-api";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";

export const POST = withAuth(async (request, { userId, params }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  const { id } = await params;
  return respond(await accountsApi(getAppDb()).correct(userId, String(id), body), request);
});
