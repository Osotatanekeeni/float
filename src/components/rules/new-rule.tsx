"use client";

import { useRouter } from "next/navigation";
import { RuleForm, type AccountOption } from "./rule-form";

export function NewRule({ ruleType, accounts, today }: { ruleType: "income" | "expense"; accounts: AccountOption[]; today: string }) {
  const router = useRouter();
  const back = ruleType === "income" ? "/income" : "/expenses";
  return (
    <RuleForm
      ruleType={ruleType}
      accounts={accounts}
      today={today}
      onSaved={() => {
        router.push(back);
        router.refresh();
      }}
    />
  );
}
