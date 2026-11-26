import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { respond } from "@/server/http";
import { settingsApi } from "@/server/settings-api";

export const DELETE = withAuth(async (request, { userId, params }) => {
  const { id } = await params;
  return respond(await settingsApi(getAppDb()).removeRate(userId, String(id)), request);
});
