import { getAppDb } from "@/db/app";
import { accountsApi } from "@/server/accounts-api";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";

export const GET = withAuth(async (request, { userId }) => {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  return respond(await accountsApi(getAppDb()).list(userId, query), request);
});

export const POST = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await accountsApi(getAppDb()).create(userId, body), request);
});
