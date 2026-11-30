import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { NewCommitment } from "@/components/commitments/new-commitment";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppDb } from "@/db/app";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";

export const metadata: Metadata = { title: "Reserve money" };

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
  return (
    <NewCommitment
      accounts={snapshot.accounts.map(({ id, name, currency }) => ({ id, name, currency }))}
      expenses={snapshot.expenses.map(({ id, name }) => ({ id, name }))}
      currency={snapshot.settings.baseCurrency}
    />
  );
}

export default function NewCommitmentPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Reserve money</h1>
      <Card>
        <CardHeader>
          <CardTitle>What is it for?</CardTitle>
          <CardDescription>Reserved money stays in your account but stops counting as available at once.</CardDescription>
        </CardHeader>
        <Suspense fallback={<div role="status" aria-label="Loading" className="h-96 animate-pulse rounded-card bg-surface-2" />}>
          <Form />
        </Suspense>
      </Card>
    </div>
  );
}
