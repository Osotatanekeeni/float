import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { commitmentsApi } from "@/server/commitments-api";
import { respond } from "@/server/http";

export const POST = withAuth(async (request, { userId, params }) => {
  const { id } = await params;
  return respond(await commitmentsApi(getAppDb()).release(userId, String(id)), request);
});
