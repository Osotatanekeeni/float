import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { exportUserData } from "@/db/repos/account-data";
import { withAuth } from "@/server/auth/guard";

/** GET /api/export: all of the user's data as a JSON download. */
export const GET = withAuth(async (_request, { userId }) => {
  const data = await withUser(getAppDb(), userId, (tx) => exportUserData(tx, userId));
  const day = data.exportedAt.slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="float-export-${day}.json"`,
      "cache-control": "no-store",
    },
  });
});
