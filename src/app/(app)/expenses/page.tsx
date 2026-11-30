import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RuleList } from "@/components/rules/rule-list";
import { Button } from "@/components/ui/button";
import { getAppDb } from "@/db/app";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";

export const metadata: Metadata = { title: "Expenses" };

async function Rules() {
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
  return <RuleList ruleType="expense" snapshot={snapshot} />;
}

export default function ExpensesPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Expenses</h1>
        <Button asChild variant="secondary">
          <Link href="/expenses/new">
            <Plus aria-hidden />
            Add an expense
          </Link>
        </Button>
      </div>
      <Suspense fallback={<div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-card bg-surface-2" />}>
        <Rules />
      </Suspense>
    </div>
  );
}
