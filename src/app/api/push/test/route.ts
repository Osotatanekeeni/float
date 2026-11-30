import { getAppDb } from "@/db/app";
import { withAuth } from "@/server/auth/guard";
import { respond } from "@/server/http";
import { pushApi } from "@/server/push-api";

export const POST = withAuth(async (request, { userId }) => respond(await pushApi(getAppDb()).test(userId), request));
