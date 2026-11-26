import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { WhatIf } from "@/components/what-if/what-if";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { loadWhatIfPage } from "@/server/what-if-page";

export const metadata: Metadata = { title: "What if" };

async function WhatIfData() {
  await connection();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const { snapshot, scenarios } = await loadWhatIfPage(userId);
  if (!snapshot) redirect("/sign-in");
  if (snapshot.accounts.length === 0) redirect("/accounts/new");
  return <WhatIf snapshot={{ asOf: new Date().toISOString(), ...snapshot }} saved={scenarios.map(({ id, name, changes }) => ({ id, name, changes }))} />;
}

export default function WhatIfPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">What if</h1>
      <p className="-mt-2 text-sm text-ink-2">Try a decision before you make it. Nothing real changes here.</p>
      <Suspense fallback={<div role="status" aria-label="Loading" className="h-96 animate-pulse rounded-card bg-surface-2" />}>
        <WhatIfData />
      </Suspense>
    </div>
  );
}
