import { getAppDb } from "@/db/app";
import { alertsApi } from "@/server/alerts-api";
import { withAuth } from "@/server/auth/guard";
import { respond } from "@/server/http";

/** PATCH /api/alerts/:id dismisses an alert. */
export const PATCH = withAuth(async (request, { userId, params }) => {
  const { id } = await params;
  return respond(await alertsApi(getAppDb()).dismiss(userId, String(id)), request);
});
