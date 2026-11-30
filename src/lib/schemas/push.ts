import { z } from "zod";

// What PushSubscription.toJSON() gives the browser; validated before it is stored (never trust the client).
export const pushSubscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://", "Push endpoints are https").max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

export const unsubscribeSchema = z.object({ endpoint: z.url().max(1000) });
