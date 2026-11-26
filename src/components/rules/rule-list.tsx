import { CalendarPlus, Landmark, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import { describeSchedule, nextDate } from "@/lib/rules/describe-schedule";
import type { Snapshot } from "@/lib/snapshot/types";
import { certaintyLabels as certaintyLabel, kindLabels } from "@/lib/rules/labels";
import { RuleActions } from "./rule-actions";

/** Income sources or expenses, each with its next due date and certainty (PRD Plan screen). */
export function RuleList({ ruleType, snapshot }: { ruleType: "income" | "expense"; snapshot: Snapshot }) {
  const isIncome = ruleType === "income";
  const accounts = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const newHref = isIncome ? "/income/new" : "/expenses/new";

  if (snapshot.accounts.length === 0) {
    return (
      <Card>
        <CardHeader>
          <Landmark aria-hidden className="size-6 text-brand" />
          <CardTitle>Add an account first</CardTitle>
          <CardDescription>{isIncome ? "Income" : "An expense"} is paid into or out of one of your accounts.</CardDescription>
        </CardHeader>
        <Button asChild>
          <Link href="/accounts/new">
            <Plus aria-hidden />
            Add an account
          </Link>
        </Button>
      </Card>
    );
  }

  const rules = isIncome ? snapshot.incomes : snapshot.expenses;
  if (rules.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CalendarPlus aria-hidden className="size-6 text-brand" />
          <CardTitle>{isIncome ? "No income yet" : "No expenses yet"}</CardTitle>
          <CardDescription>
            {isIncome
              ? "Add what you expect to be paid, and how sure you are. Only confirmed income counts in Safe-to-Spend."
              : "Add your bills, subscriptions and repayments so Float can look ahead."}
          </CardDescription>
        </CardHeader>
        <Button asChild>
          <Link href={newHref}>
            <Plus aria-hidden />
            {isIncome ? "Add income" : "Add an expense"}
          </Link>
        </Button>
      </Card>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {rules.map((rule) => {
        const account = accounts.get(rule.accountId);
        const next = nextDate(rule.schedule, snapshot.today);
        return (
          <li key={rule.id}>
            <Card className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 text-lg font-semibold text-ink">{rule.name}</h2>
                <p className="money shrink-0 text-lg font-semibold text-ink">{formatMoney(rule.amountMinor, account?.currency ?? snapshot.settings.baseCurrency)}</p>
              </div>
              <p className="text-sm text-ink-2">
                {describeSchedule(rule.schedule)} · {next ? `Next: ${formatDay(next)}` : "Nothing more due"}
              </p>
              <p className="text-[0.8125rem] text-ink-2">
                {"certainty" in rule ? null : `${kindLabels[rule.kind]} · `}
                {account?.name}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {"certainty" in rule ? <StatusPill state={rule.certainty === "confirmed" ? "income" : "planned"}>{certaintyLabel[rule.certainty]}</StatusPill> : null}
                {"paused" in rule && rule.paused ? <StatusPill state="info">Paused: not in your forecast</StatusPill> : null}
              </div>
              <RuleActions ruleType={ruleType} id={rule.id} name={rule.name} paused={"paused" in rule ? rule.paused : undefined} />
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
