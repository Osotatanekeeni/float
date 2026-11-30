import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Breakdown } from "@/components/breakdown/breakdown";
import { getAppDb } from "@/db/app";
import { breakdownView } from "@/lib/breakdown/breakdown-view";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";

export const metadata: Metadata = { title: "How Safe-to-Spend is worked out" };

async function BreakdownData() {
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
  return <Breakdown view={breakdownView(snapshot)} />;
}

export default function SafeToSpendPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <Link href="/home" className="-ml-1 inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-brand">
        <ChevronLeft aria-hidden className="size-4" />
        Home
      </Link>
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">How Safe-to-Spend is worked out</h1>
      <Suspense fallback={<div role="status" aria-label="Loading breakdown" className="h-96 animate-pulse rounded-card bg-surface-2" />}>
        <BreakdownData />
      </Suspense>
    </div>
  );
}
