import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignInForm } from "./sign-in-form";
import { DevSignIn } from "./dev-sign-in";
import { SignInNotice } from "./sign-in-notice";
import { SnapshotClear } from "@/components/offline/snapshot-sync";
import { guestSignInAction } from "./actions";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Sign in" };

async function RedirectIfSignedIn() {
  await connection(); // the session is per request; opt out of prerendering before auth() touches crypto
  if ((await auth())?.user) redirect("/home");
  return null;
}

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-12">
      <p className="text-[length:var(--text-hero)] font-bold text-brand">float</p>
      <Card>
        <CardHeader>
          <CardTitle as="h1">Sign in</CardTitle>
          <CardDescription>
            Enter your email and we will send you a link. There is no password to remember.
          </CardDescription>
        </CardHeader>
        <Suspense>
          <SignInNotice />
        </Suspense>
        <SignInForm />
        <DevSignIn />
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Just looking?</CardTitle>
          <CardDescription>
            Try Float with Tolu, a freelancer with income from clients, bills and rent to plan for. Your own copy, no sign-up; it is deleted after a day.
          </CardDescription>
        </CardHeader>
        <form action={guestSignInAction}>
          <Button type="submit" variant="outline" className="w-full">
            Try the demo
          </Button>
        </form>
      </Card>
      <SnapshotClear />
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
    </main>
  );
}
