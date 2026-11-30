import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { BufferAlerts } from "@/components/home/buffer-alerts";
import { NextItems } from "@/components/home/next-items";
import { SafeToSpendPanel } from "@/components/home/safe-to-spend-panel";
import { SetupChecklist, setupComplete } from "@/components/home/setup-checklist";
import { InsightList } from "@/components/insights/insight-list";
import { InstallCard } from "@/components/pwa/install";
import { getAppDb } from "@/db/app";
import { formatLongDay } from "@/lib/format-date";
import { homeSummary } from "@/lib/home/home-summary";
import { insights } from "@/lib/insights/insights";
import { timelineView } from "@/lib/timeline/timeline-view";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";
import { alertsApi } from "@/server/alerts-api";
import { deliverPendingAlerts } from "@/server/alerts/deliver";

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
  const alerts = summary.state === "ready" ? await alertsApi(getAppDb()).check(userId) : [];
  // Send new alerts by push or email after the page has gone out, so nobody waits on a push service.
  if (alerts.length) after(() => deliverPendingAlerts(getAppDb(), userId).catch(() => undefined));

  return (
    <>
      <p className="-mt-2 text-sm text-ink-2">{formatLongDay(summary.today)}</p>
      {summary.state === "no-accounts" ? (
        <SetupChecklist snapshot={snapshot} />
      ) : (
        <>
          <BufferAlerts alerts={alerts.map((a) => ({ id: a.id, data: a.data }))} />
          <SafeToSpendPanel summary={summary} />
          {setupComplete(snapshot) ? null : <SetupChecklist snapshot={snapshot} />}
          {summary.state === "ready" ? (
            <>
              <InsightList items={insights(snapshot).slice(0, 3)} />
              <NextItems view={timelineView(snapshot, "cautious")} />
              <InstallCard />
            </>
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
    </div>
  );
}
