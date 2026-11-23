import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Timeline } from "@/components/timeline/timeline";
import { getAppDb } from "@/db/app";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";

export const metadata: Metadata = { title: "Timeline" };

async function TimelineData() {
  await connection();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const snapshot = await snapshotApi(getAppDb()).load(userId);
  if (!snapshot) redirect("/sign-in");
  return <Timeline snapshot={snapshot} />;
}

function TimelineSkeleton() {
  return (
    <div role="status" aria-label="Loading timeline" className="flex flex-col gap-3">
      <div className="h-14 animate-pulse rounded-card bg-surface-2" />
      <div className="h-20 animate-pulse rounded-card bg-surface-2" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-input bg-surface-2" />
      ))}
    </div>
  );
}

export default function TimelinePage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Timeline</h1>
      <Suspense fallback={<TimelineSkeleton />}>
        <TimelineData />
      </Suspense>
    </div>
  );
}
