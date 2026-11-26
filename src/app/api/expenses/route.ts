import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { badJson, readJson, respond } from "@/server/http";
import { rulesApi } from "@/server/rules-api";

export const GET = withAuth(async (request, { userId }) => {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  return respond(await rulesApi(getAppDb(), "expense").list(userId, query), request);
});

export const POST = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await rulesApi(getAppDb(), "expense").create(userId, body, request.headers.get("idempotency-key") ?? undefined), request);
});
