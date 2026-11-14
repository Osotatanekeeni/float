"use client";

import { useRouter } from "next/navigation";
import { AccountForm } from "@/components/accounts/account-form";

export function NewAccount() {
  const router = useRouter();
  return (
    <AccountForm
      onCreated={() => {
        router.push("/accounts");
        router.refresh();
      }}
    />
  );
}
