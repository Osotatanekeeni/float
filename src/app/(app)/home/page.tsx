import { CalendarPlus, Landmark, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { signOutAction, signOutEverywhereAction } from "@/app/sign-in/actions";
import { SafeToSpendPanel } from "@/components/home/safe-to-spend-panel";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppDb } from "@/db/app";
import { formatLongDay } from "@/lib/format-date";
import { homeSummary } from "@/lib/home/home-summary";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";

export const metadata: Metadata = { title: "Home" };

async function Home() {
  await connection(); // per-request data; never prerendered
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const snapshot = await snapshotApi(getAppDb()).load(userId);
  if (!snapshot) redirect("/sign-in");
  const summary = homeSummary(snapshot);

  return (
    <>
      <p className="-mt-2 text-sm text-ink-2">{formatLongDay(summary.today)}</p>
      {summary.state === "no-accounts" ? (
        <Card>
          <CardHeader>
            <Landmark aria-hidden className="size-6 text-brand" />
            <CardTitle>Start with the account you spend from</CardTitle>
            <CardDescription>Float needs a balance before it can tell you what is safe to spend.</CardDescription>
          </CardHeader>
          <Button asChild>
            <Link href="/accounts/new">
              <Plus aria-hidden />
              Add an account
            </Link>
          </Button>
        </Card>
      ) : (
        <>
          <SafeToSpendPanel summary={summary} />
          {summary.state === "no-plan" ? (
            <Card>
              <CardHeader>
                <CalendarPlus aria-hidden className="size-6 text-brand" />
                <CardTitle>Add your income and bills</CardTitle>
                <CardDescription>
                  Right now Safe-to-Spend is your balance less your buffer. Add what you expect to earn and pay so it can look 90 days ahead.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : null}
        </>
      )}
    </>
  );
}

function HomeSkeleton() {
  return (
    <div role="status" aria-label="Loading Safe-to-Spend" className="flex flex-col gap-3">
      <div className="h-4 w-40 animate-pulse rounded bg-surface-2" />
      <div className="h-64 animate-pulse rounded-card bg-brand-soft" />
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Home</h1>
      <Suspense fallback={<HomeSkeleton />}>
        <Home />
      </Suspense>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        <form action={signOutAction}>
          <Button type="submit" variant="outline">
            Sign out
          </Button>
        </form>
        <form action={signOutEverywhereAction}>
          <Button type="submit" variant="ghost">
            Sign out on all devices
          </Button>
        </form>
      </div>
    </div>
  );
}
