import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { getAccount } from "@/db/repos/accounts";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { AccountsSkeleton } from "../../skeleton";
import { Import } from "./import";

export const metadata: Metadata = { title: "Import transactions" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Content({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const account = await withUser(getAppDb(), userId, (tx) => getAccount(tx, userId, id));
  if (!account) notFound();
  return (
    <>
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Import into {account.name}</h1>
      <Card>
        <CardHeader>
          <CardTitle>Bank statement (CSV)</CardTitle>
          <CardDescription>Float finds the columns, shows what it will add and flags rows already in this account.</CardDescription>
        </CardHeader>
        <Import accountId={account.id} currency={account.currency} />
      </Card>
    </>
  );
}

export default function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Suspense fallback={<AccountsSkeleton />}>
        <Back params={params} />
        <Content params={params} />
      </Suspense>
    </div>
  );
}

async function Back({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Link href={`/accounts/${id}`} className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-2 hover:text-ink">
      <ArrowLeft aria-hidden className="size-4" />
      Back to account
    </Link>
  );
}
