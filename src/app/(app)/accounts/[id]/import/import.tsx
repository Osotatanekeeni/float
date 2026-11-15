"use client";

import { useRouter } from "next/navigation";
import { ImportForm } from "@/components/accounts/import-form";

export function Import({ accountId, currency }: { accountId: string; currency: string }) {
  const router = useRouter();
  return (
    <ImportForm
      accountId={accountId}
      currency={currency}
      onDone={() => {
        router.push(`/accounts/${accountId}`);
        router.refresh();
      }}
    />
  );
}
