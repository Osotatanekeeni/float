import { ArrowLeftRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccountsList } from "@/components/accounts/accounts-list";
import { Button } from "@/components/ui/button";
import { getAppDb } from "@/db/app";
import { withUser } from "@/db/client";
import { listAccountsPage } from "@/db/repos/accounts";
import { reservedByAccount } from "@/db/repos/commitments";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { AccountsSkeleton } from "./skeleton";

export const metadata: Metadata = { title: "Accounts" };

async function Accounts() {
  await connection();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const { page, reserved } = await withUser(getAppDb(), userId, async (tx) => ({
    page: await listAccountsPage(tx, userId, { limit: 100 }),
    reserved: await reservedByAccount(tx, userId),
  }));
  return <AccountsList accounts={page.items.filter((a) => !a.archivedAt).map((a) => ({ ...a, reservedMinor: reserved[a.id] ?? 0 }))} />;
}

export default function AccountsPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Accounts</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/accounts/transfer">
              <ArrowLeftRight aria-hidden />
              Move money
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/accounts/new">
              <Plus aria-hidden />
              Add account
            </Link>
          </Button>
        </div>
      </div>
      <Suspense fallback={<AccountsSkeleton />}>
        <Accounts />
      </Suspense>
    </div>
  );
}
