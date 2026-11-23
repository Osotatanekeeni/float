import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { listAccountsPage } from "@/db/repos/accounts";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { AccountsSkeleton } from "../skeleton";
import { Transfer } from "./transfer";

export const metadata: Metadata = { title: "Move money" };

async function TransferCard() {
  await connection();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const page = await withUser(getAppDb(), userId, (tx) => listAccountsPage(tx, userId, { limit: 100 }));
  const accounts = page.items.filter((a) => !a.archivedAt);

  if (accounts.length < 2) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>You need two accounts</CardTitle>
          <CardDescription>Add another account, then you can move money between them.</CardDescription>
        </CardHeader>
        <Button asChild>
          <Link href="/accounts/new">Add an account</Link>
        </Button>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Transfer details</CardTitle>
        <CardDescription>Moving money between your own accounts never changes your combined total. Different currencies use the rate you enter.</CardDescription>
      </CardHeader>
      <Transfer accounts={accounts} />
    </Card>
  );
}

export default function TransferPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Move money</h1>
      <Suspense fallback={<AccountsSkeleton />}>
        <TransferCard />
      </Suspense>
    </div>
  );
}
