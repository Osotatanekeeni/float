import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { respond } from "@/server/http";
import { snapshotApi } from "@/server/snapshot-api";

export const GET = withAuth(async (request, { userId }) => respond(await snapshotApi(getAppDb()).get(userId), request));
