import { ArrowLeft, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { TransactionsList } from "@/components/accounts/transactions-list";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { accountBalance, getAccount, listAccountTransactions } from "@/db/repos/accounts";
import { formatMoney } from "@/lib/format-money";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { AccountsSkeleton } from "../skeleton";

export const metadata: Metadata = { title: "Account" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Detail({ params }: { params: Promise<{ id: string }> }) {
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
  // One transaction; another user's account looks exactly like one that does not exist.
  const data = await withUser(getAppDb(), userId, async (tx) => {
    const account = await getAccount(tx, userId, id);
    if (!account) return undefined;
    return {
      account,
      balance: (await accountBalance(tx, userId, id)) ?? 0,
      transactions: await listAccountTransactions(tx, userId, id),
    };
  });
  if (!data) notFound();
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">{data.account.name}</h1>
        <p className="money mt-1 text-xl font-semibold text-ink">{formatMoney(data.balance, data.account.currency)}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">Transactions</h2>
        <Button asChild variant="outline">
          <Link href={`/accounts/${data.account.id}/import`}>
            <Upload aria-hidden />
            Import CSV
          </Link>
        </Button>
      </div>
      <TransactionsList transactions={data.transactions} currency={data.account.currency} />
    </>
  );
}

export default function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <Link href="/accounts" className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" />
        All accounts
      </Link>
      <Suspense fallback={<AccountsSkeleton />}>
        <Detail params={params} />
      </Suspense>
    </div>
  );
}
