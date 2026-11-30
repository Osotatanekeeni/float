import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { functions } from "@/inngest/functions";

// Inngest syncs and calls Float's functions here. It has no user session: in production Inngest signs
// every request with INNGEST_SIGNING_KEY and serve() verifies it.
export const { GET, POST, PUT } = serve({ client: inngest, functions });
