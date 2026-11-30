import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { QuickAdd } from "@/components/add/quick-add";
import { getAppDb } from "@/db/app";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";

export const metadata: Metadata = { title: "Add" };

async function Data() {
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
  if (snapshot.accounts.length === 0) redirect("/accounts/new");
  return <QuickAdd accounts={snapshot.accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))} today={String(snapshot.today)} />;
}

export default function AddPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Add</h1>
      <Suspense fallback={<div role="status" aria-label="Loading" className="h-80 animate-pulse rounded-card bg-surface-2" />}>
        <Data />
      </Suspense>
    </div>
  );
}
