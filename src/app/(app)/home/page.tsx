import { CalendarPlus, Landmark, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { NextItems } from "@/components/home/next-items";
import { SafeToSpendPanel } from "@/components/home/safe-to-spend-panel";
import { InsightList } from "@/components/insights/insight-list";
import { InstallCard } from "@/components/pwa/install";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppDb } from "@/db/app";
import { formatLongDay } from "@/lib/format-date";
import { homeSummary } from "@/lib/home/home-summary";
import { insights } from "@/lib/insights/insights";
import { timelineView } from "@/lib/timeline/timeline-view";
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
          ) : (
            <>
              <InsightList items={insights(snapshot).slice(0, 3)} />
              <NextItems view={timelineView(snapshot, "cautious")} />
              <InstallCard />
            </>
          )}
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
    </div>
  );
}
