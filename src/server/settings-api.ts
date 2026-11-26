import { calendarDate, fxRate } from "@float/engine";
import { withUser, type Db } from "@/db/client";
import { createRate, deleteRate, listRates, updateSettings } from "@/db/repos/settings";
import { fxRateSchema, settingsSchema } from "@/lib/schemas/settings";
import { fail, invalid, isUuid, parseBody, toMinor, type ApiResult } from "@/server/api-helpers";
import { getProfile } from "@/server/users";

/** PATCH /api/me and /api/fx-rates. One transaction per call. */
export function settingsApi(db: Db) {
  return {
    async update(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(settingsSchema, input);
      if (!p.ok) return p.result;
      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        const profile = await getProfile(tx, userId);
        if (!profile) return fail(404, "not_found", "Profile not found");
        let bufferMinor: number | undefined;
        if (p.data.buffer !== undefined) {
          const parsed = toMinor(p.data.buffer, profile.baseCurrency, "buffer");
          if (!parsed.ok) return parsed.result;
          if (parsed.minor < 0) return invalid({ buffer: "The buffer can't be negative" });
          bufferMinor = parsed.minor;
        }
        const saved = await updateSettings(tx, userId, {
          ...(bufferMinor !== undefined && { bufferMinor }),
          ...(p.data.defaultMode && { defaultMode: p.data.defaultMode }),
          ...(p.data.timezone && { timezone: p.data.timezone }),
        });
        return { status: 200, body: saved };
      });
    },

    async listRates(userId: string): Promise<ApiResult> {
      const items = await withUser(db, userId, (tx) => listRates(tx, userId));
      return { status: 200, body: { items, nextCursor: null } };
    },

    async addRate(userId: string, input: unknown): Promise<ApiResult> {
      const p = parseBody(fxRateSchema, input);
      if (!p.ok) return p.result;
      return withUser(db, userId, async (tx): Promise<ApiResult> => {
        const profile = await getProfile(tx, userId);
        if (!profile) return fail(404, "not_found", "Profile not found");
        if (p.data.from === profile.baseCurrency) return invalid({ from: "Choose a currency other than your base currency" });
        try {
          fxRate({ from: p.data.from, to: profile.baseCurrency, rate: p.data.rate, effectiveDate: calendarDate(p.data.effectiveDate) });
        } catch (error) {
          return invalid({ rate: error instanceof Error ? error.message : "Enter a valid rate" });
        }
        const id = await createRate(tx, userId, { from: p.data.from, to: profile.baseCurrency, rate: p.data.rate, effectiveDate: p.data.effectiveDate, sourceNote: p.data.sourceNote });
        return { status: 201, body: { id, from: p.data.from, to: profile.baseCurrency, rate: p.data.rate, effectiveDate: p.data.effectiveDate, sourceNote: p.data.sourceNote ?? null } };
      });
    },

    async removeRate(userId: string, id: string): Promise<ApiResult> {
      if (!isUuid(id)) return fail(404, "not_found", "Rate not found");
      const removed = await withUser(db, userId, (tx) => deleteRate(tx, userId, id));
      return removed ? { status: 204, body: null } : fail(404, "not_found", "Rate not found");
    },
  };
}
