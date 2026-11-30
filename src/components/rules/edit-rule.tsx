"use client";

import { useRouter } from "next/navigation";
import { RuleForm, type AccountOption, type RuleInitial } from "./rule-form";

export function EditRule({ ruleType, accounts, today, initial }: { ruleType: "income" | "expense"; accounts: AccountOption[]; today: string; initial: RuleInitial }) {
  const router = useRouter();
  const back = ruleType === "income" ? "/income" : "/expenses";
  return (
    <RuleForm
      ruleType={ruleType}
      accounts={accounts}
      today={today}
      initial={initial}
      onSaved={() => {
        router.push(back);
        router.refresh();
      }}
    />
  );
}
