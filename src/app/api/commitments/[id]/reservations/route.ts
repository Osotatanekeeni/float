import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { commitmentsApi } from "@/server/commitments-api";
import { badJson, readJson, respond } from "@/server/http";

export const POST = withAuth(async (request, { userId, params }) => {
  const body = await readJson(request);
  if (body === undefined) return badJson();
  const { id } = await params;
  return respond(await commitmentsApi(getAppDb()).change(userId, String(id), body), request);
});
