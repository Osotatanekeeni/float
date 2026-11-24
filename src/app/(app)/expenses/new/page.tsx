import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { NewRule } from "@/components/rules/new-rule";
import { Card } from "@/components/ui/card";
import { getAppDb } from "@/db/app";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";

export const metadata: Metadata = { title: "Add an expense" };

async function Form() {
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
  const accounts = snapshot.accounts.map(({ id, name, currency }) => ({ id, name, currency }));
  return <NewRule ruleType="expense" accounts={accounts} today={String(snapshot.today)} />;
}

export default function NewExpensesPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Add an expense</h1>
      <Card>
        <Suspense fallback={<div role="status" aria-label="Loading" className="h-96 animate-pulse rounded-card bg-surface-2" />}>
          <Form />
        </Suspense>
      </Card>
    </div>
  );
}
