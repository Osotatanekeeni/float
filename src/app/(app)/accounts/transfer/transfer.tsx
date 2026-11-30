"use client";

import { useRouter } from "next/navigation";
import { TransferForm } from "@/components/accounts/transfer-form";
import type { AccountRow } from "@/components/accounts/accounts-list";

export function Transfer({ accounts }: { accounts: AccountRow[] }) {
  const router = useRouter();
  return (
    <TransferForm
      accounts={accounts}
      onDone={() => {
        router.push("/accounts");
        router.refresh();
      }}
    />
  );
}
