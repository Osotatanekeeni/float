import { apiError } from "@/lib/api-error";
import { isJobAuthorised, runAlertsJob } from "@/server/jobs/alerts-job";

/**
 * POST /api/jobs/alerts, for a scheduler (Inngest, or any cron) to call daily with the JOBS_SECRET bearer
 * token. Not a user route: it never takes a session and returns counts only.
 */
export async function POST(request: Request) {
  if (!isJobAuthorised(request.headers.get("authorization"), process.env.JOBS_SECRET)) {
    return apiError(401, "unauthorized", "Missing or wrong job secret");
  }
  return Response.json(await runAlertsJob(), { headers: { "cache-control": "no-store" } });
}
