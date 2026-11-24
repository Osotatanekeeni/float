import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { commitmentsApi } from "@/server/commitments-api";
import { badJson, readJson, respond } from "@/server/http";

export const GET = withAuth(async (request, { userId }) => respond(await commitmentsApi(getAppDb()).list(userId), request));

export const POST = withAuth(async (request, { userId }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  return respond(await commitmentsApi(getAppDb()).create(userId, body), request);
});
