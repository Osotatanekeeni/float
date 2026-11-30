import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";

// "/" isn't a page of its own: signed-in people go to their home screen, everyone else to sign-in, which
// also offers the guest demo. (The design system stays at /design-system for reviewers, unlinked.)
export default async function Root() {
  await connection(); // the session is per request; never prerender this redirect
  redirect((await auth())?.user ? "/home" : "/sign-in");
}
