import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { money, toMajorString } from "@float/engine";
import { Card } from "@/components/ui/card";
import { getAppDb } from "@/db/app";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { snapshotApi } from "@/server/snapshot-api";
import { EditRule } from "./edit-rule";
import type { RuleInitial } from "./rule-form";

type Params = Promise<{ id: string }>;

async function Form({ ruleType, params }: { ruleType: "income" | "expense"; params: Params }) {
  await connection();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const { id } = await params;
  const snapshot = await snapshotApi(getAppDb()).load(userId);
  if (!snapshot) redirect("/sign-in");

  const income = ruleType === "income" ? snapshot.incomes.find((r) => r.id === id) : undefined;
  const expense = ruleType === "expense" ? snapshot.expenses.find((r) => r.id === id) : undefined;
  const rule = income ?? expense;
  if (!rule) notFound();
  const currency = snapshot.accounts.find((a) => a.id === rule.accountId)?.currency ?? snapshot.settings.baseCurrency;
  const initial: RuleInitial = {
    id: rule.id,
    name: rule.name,
    accountId: rule.accountId,
    amount: toMajorString(money(rule.amountMinor, currency)).replace(/\.0+$/, ""),
    schedule: rule.schedule,
    ...(income && { certainty: income.certainty }),
    ...(expense && { kind: expense.kind }),
  };
  return (
    <EditRule
      ruleType={ruleType}
      accounts={snapshot.accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
      today={String(snapshot.today)}
      initial={initial}
    />
  );
}

/** Shared by /income/[id]/edit and /expenses/[id]/edit. */
export function EditRulePage({ ruleType, params }: { ruleType: "income" | "expense"; params: Params }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">{ruleType === "income" ? "Edit income" : "Edit expense"}</h1>
      <Card>
        <Suspense fallback={<div role="status" aria-label="Loading" className="h-96 animate-pulse rounded-card bg-surface-2" />}>
          <Form ruleType={ruleType} params={params} />
        </Suspense>
      </Card>
    </div>
  );
}
