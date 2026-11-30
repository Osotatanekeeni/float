import "server-only";
import { z } from "zod";
import { getAppDb } from "@/db/app";
import { alertsApi } from "@/server/alerts-api";
import { inngest } from "./client";

const payload = z.object({ userId: z.uuid() });

/**
 * Checks one person's forecast for new buffer crossings and records them (FLT-FCT-06). The work sits in a
 * durable step, so once it has run, a retry later in the function doesn't redo it. The result holds counts
 * and dates only: step outputs are stored by Inngest, and amounts tied to a person never leave the app.
 */
export const checkBufferAlerts = inngest.createFunction(
  { id: "check-buffer-alerts", name: "Check buffer alerts", triggers: [{ event: "float/alerts.check" }] },
  async ({ event, step }) => {
    const { userId } = payload.parse(event.data);
    const alerts = await step.run("record-buffer-crossings", async () => {
      const open = await alertsApi(getAppDb()).check(userId);
      return { openAlerts: open.length, crossingDates: open.map((a) => a.data.date) };
    });
    return {
      checked: true,
      openAlerts: alerts.openAlerts,
      crossingDates: alerts.crossingDates,
      summary: alerts.openAlerts === 0 ? "No buffer crossings in the next 90 days" : `${alerts.openAlerts} buffer crossing(s) recorded`,
    };
  },
);

export const functions = [checkBufferAlerts];
