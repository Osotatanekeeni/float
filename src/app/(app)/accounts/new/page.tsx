import type { Metadata } from "next";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NewAccount } from "./new-account";

export const metadata: Metadata = { title: "Add account" };

export default function NewAccountPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Add account</h1>
      <Card>
        <CardHeader>
          <CardTitle>Account details</CardTitle>
          <CardDescription>The opening balance is recorded as your first adjustment, so history always adds up.</CardDescription>
        </CardHeader>
        <NewAccount />
      </Card>
    </div>
  );
}
