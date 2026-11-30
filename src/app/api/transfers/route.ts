import { getAppDb } from "@/db/app";
import { accountsApi } from "@/server/accounts-api";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";

export const POST = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await accountsApi(getAppDb()).transfer(userId, body), request);
});
