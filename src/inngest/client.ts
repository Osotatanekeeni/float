import { Inngest } from "inngest";

/**
 * Float's background jobs (stack table: Inngest). Dev mode, which talks to the local Dev Server and skips
 * request signing, is only ever on outside production; production needs INNGEST_SIGNING_KEY.
 */
export const inngest = new Inngest({ id: "float", isDev: process.env.NODE_ENV !== "production" });
