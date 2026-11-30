"use client";

import { useRouter } from "next/navigation";
import { CommitmentForm } from "./commitment-form";

export function NewCommitment(props: { accounts: { id: string; name: string; currency: string }[]; expenses: { id: string; name: string }[]; currency: string }) {
  const router = useRouter();
  return (
    <CommitmentForm
      {...props}
      onSaved={() => {
        router.push("/commitments");
        router.refresh();
      }}
    />
  );
}
