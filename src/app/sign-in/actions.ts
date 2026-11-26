"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signIn, signOut } from "@/auth";
import { getAdminDb } from "@/db/admin";
import { signInSchema } from "@/lib/schemas/auth";
import { sessionCookieName } from "@/server/auth/config";
import { TOLU_EMAIL } from "@/db/seed/tolu";
import { assertDevLoginEnabled, createDevSession } from "@/server/auth/dev-login";
import { createGuestSession } from "@/server/auth/guest";
import { requireUserId } from "@/server/auth/guard";
import { isOverSignInLimit } from "@/server/auth/rate-limit";
import { signOutEverywhere } from "@/server/auth/sessions";

export type SignInResult =
  | { ok: false; error: "invalid"; fields: { email: string } }
  | { ok: false; error: "rate_limited"; retryAfterSeconds: number }
  | { ok: false; error: "failed" };

export async function requestMagicLink(input: unknown): Promise<SignInResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: { email: "Enter a valid email address" } };

  // redirect: false so a refused or failed send comes back as a URL we can inspect, instead of Auth.js
  // redirecting to an error page with no explanation.
  const url = await signIn("email", { email: parsed.data.email, redirect: false, redirectTo: "/home" });
  if (typeof url === "string" && !url.includes("error=")) redirect("/sign-in/check-email");

  const limit = await isOverSignInLimit(getAdminDb(), parsed.data.email, new Date());
  if (limit.limited) return { ok: false, error: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds };
  return { ok: false, error: "failed" };
}

export async function signOutAction() {
  await signOut({ redirectTo: "/sign-in" });
}

export async function signOutEverywhereAction() {
  const userId = await requireUserId(auth);
  await signOutEverywhere(getAdminDb(), userId);
  redirect("/sign-in");
}

async function signInDevProfile(profile?: { email: string; name: string }) {
  assertDevLoginEnabled(process.env);
  const { token, expires } = await createDevSession(getAdminDb(), new Date(), profile);
  (await cookies()).set(sessionCookieName(false), token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
    expires,
  });
  redirect("/home");
}

/** Development shortcut (see dev-login.ts). Throws anywhere but local `next dev`. */
export async function devSignInAction() {
  await signInDevProfile();
}

/** Signs in as Tolu, the demo profile created by `pnpm db:seed`. Development only. */
export async function devDemoSignInAction() {
  await signInDevProfile({ email: TOLU_EMAIL, name: "Tolu" });
}

/**
 * "Try the demo" (D3): a private copy of Tolu for this visitor, no sign-up. Works in production; the
 * copy and its session expire after a day.
 */
export async function guestSignInAction() {
  const { token, expires } = await createGuestSession(getAdminDb(), new Date());
  const secure = process.env.NODE_ENV === "production";
  (await cookies()).set(sessionCookieName(secure), token, { httpOnly: true, sameSite: "lax", path: "/", secure, expires });
  redirect("/home");
}
