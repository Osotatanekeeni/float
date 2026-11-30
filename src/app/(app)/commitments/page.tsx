import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CommitmentList } from "@/components/commitments/commitment-list";
import { Button } from "@/components/ui/button";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { loadCommitmentsPage } from "@/server/commitments-page";

export const metadata: Metadata = { title: "Commitments" };

async function Commitments() {
  await connection();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const { snapshot, commitments } = await loadCommitmentsPage(userId);
  if (!snapshot) redirect("/sign-in");
  const accounts = snapshot.accounts.map(({ id, name, currency, balanceMinor }) => ({ id, name, currency, balanceMinor }));
  return <CommitmentList commitments={commitments} accounts={accounts} currency={snapshot.settings.baseCurrency} />;
}

export default function CommitmentsPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Commitments</h1>
        <Button asChild variant="secondary">
          <Link href="/commitments/new">
            <Plus aria-hidden />
            Reserve money
          </Link>
        </Button>
      </div>
      <Suspense fallback={<div role="status" aria-label="Loading" className="h-48 animate-pulse rounded-card bg-surface-2" />}>
        <Commitments />
      </Suspense>
    </div>
  );
}
