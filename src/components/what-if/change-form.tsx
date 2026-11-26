"use client";

import { calendarDate, parseMajor, type ScenarioChange } from "@float/engine";
import { useMemo, useState } from "react";
import { selectClass } from "@/components/rules/schedule-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDay } from "@/lib/format-date";
import type { Snapshot } from "@/lib/snapshot/types";
import { timelineView } from "@/lib/timeline/timeline-view";

type Type = ScenarioChange["type"];
const TYPES: { value: Type; label: string }[] = [
  { value: "add-expense", label: "Buy something (one-off expense)" },
  { value: "add-income", label: "Extra income" },
  { value: "delay-income", label: "Income arrives late" },
  { value: "remove-income", label: "Income doesn't come" },
  { value: "skip-expense", label: "Skip one payment" },
  { value: "remove-expense", label: "Cancel an expense" },
  { value: "change-amount", label: "A regular amount changes" },
  { value: "change-reservation", label: "Change what is reserved" },
  { value: "change-buffer", label: "Change my buffer" },
  { value: "change-mode", label: "Count more income in the chart" },
];

/** Adds one change to the scenario (SIM-01). Amounts are parsed in the right currency here, exactly. */
export function ChangeForm({ snapshot, onAdd }: { snapshot: Snapshot; onAdd: (change: ScenarioChange) => void }) {
  const today = String(snapshot.today);
  const base = snapshot.settings.baseCurrency;
  const [type, setType] = useState<Type>("add-expense");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [monthly, setMonthly] = useState(false);
  const [accountId, setAccountId] = useState(snapshot.accounts[0]?.id ?? "");
  const [pickedRule, setPickedRule] = useState("");
  const [pickedOccurrence, setPickedOccurrence] = useState("");
  const [commitmentId, setCommitmentId] = useState(snapshot.commitments[0]?.id ?? "");
  const [mode, setMode] = useState<"cautious" | "expected" | "optimistic">("expected");
  const [error, setError] = useState<string | null>(null);

  const upcoming = useMemo(() => timelineView(snapshot, "optimistic").days.flatMap((d) => d.items.map((i) => ({ ...i, date: d.date }))), [snapshot]);
  const incomeDates = upcoming.filter((i) => i.ruleType === "income");
  const expenseDates = upcoming.filter((i) => i.ruleType === "expense");
  const currencyOf = (accId: string) => snapshot.accounts.find((a) => a.id === accId)?.currency ?? base;
  const rules = [...snapshot.incomes.map((r) => ({ ...r, ruleType: "income" as const })), ...snapshot.expenses.map((r) => ({ ...r, ruleType: "expense" as const }))];

  const amountIn = (currency: string) => {
    const m = parseMajor(amount, currency);
    if (m.amountMinor <= 0 && type !== "change-reservation" && type !== "change-buffer") throw new Error("Enter an amount above zero");
    if (m.amountMinor < 0) throw new Error("Enter an amount of zero or more");
    return m;
  };

  const build = (): ScenarioChange => {
    const d = calendarDate(date);
    switch (type) {
      case "add-expense":
        if (!name.trim()) throw new Error("Say what it is");
        return { type, name: name.trim(), accountId, amount: amountIn(currencyOf(accountId)), date: d };
      case "add-income":
        if (!name.trim()) throw new Error("Say where it comes from");
        return {
          type,
          name: name.trim(),
          accountId,
          amount: amountIn(currencyOf(accountId)),
          certainty: "confirmed",
          schedule: monthly ? { kind: "monthly", start: d, day: Number(date.slice(8, 10)) } : { kind: "once", date: d },
        };
      case "delay-income":
      case "skip-expense": {
        const picked = (type === "delay-income" ? incomeDates : expenseDates).find((i) => i.key === pickedOccurrence);
        if (!picked) throw new Error("Choose which payment");
        return type === "delay-income"
          ? { type, incomeId: picked.ruleId, scheduledDate: calendarDate(picked.scheduledDate), newDate: d }
          : { type, expenseId: picked.ruleId, scheduledDate: calendarDate(picked.scheduledDate) };
      }
      case "remove-income":
        if (!pickedRule) throw new Error("Choose which income");
        return { type, incomeId: pickedRule };
      case "remove-expense":
        if (!pickedRule) throw new Error("Choose which expense");
        return { type, expenseId: pickedRule };
      case "change-amount": {
        const rule = rules.find((r) => r.id === pickedRule);
        if (!rule) throw new Error("Choose which income or expense");
        return { type, ruleType: rule.ruleType, ruleId: rule.id, amount: amountIn(currencyOf(rule.accountId)) };
      }
      case "change-reservation":
        if (!commitmentId) throw new Error("Choose a commitment");
        return { type, commitmentId, accountId, amount: amountIn(currencyOf(accountId)) };
      case "change-buffer":
        return { type, amount: amountIn(base) };
      case "change-mode":
        return { type, mode };
    }
  };

  const needsAmount = ["add-expense", "add-income", "change-amount", "change-reservation", "change-buffer"].includes(type);
  const needsAccount = ["add-expense", "add-income", "change-reservation"].includes(type);
  const amountCurrency = type === "change-buffer" ? base : type === "change-amount" ? currencyOf(rules.find((r) => r.id === pickedRule)?.accountId ?? "") : currencyOf(accountId);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          onAdd(build());
          setError(null);
          setName("");
          setAmount("");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Check the details");
        }
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="wi-type">What if…</Label>
        <select
          id="wi-type"
          className={selectClass}
          value={type}
          onChange={(e) => {
            setType(e.target.value as Type);
            setPickedRule("");
            setPickedOccurrence("");
            setError(null);
          }}
        >
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {type === "add-expense" || type === "add-income" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-name">{type === "add-expense" ? "What is it?" : "Where is it from?"}</Label>
          <Input id="wi-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={type === "add-expense" ? "New laptop" : "Side project"} />
        </div>
      ) : null}

      {type === "delay-income" || type === "skip-expense" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-occurrence">Which payment</Label>
          <select id="wi-occurrence" className={selectClass} value={pickedOccurrence} onChange={(e) => setPickedOccurrence(e.target.value)}>
            <option value="">Choose…</option>
            {(type === "delay-income" ? incomeDates : expenseDates).map((i) => (
              <option key={i.key} value={i.key}>
                {i.name}, {formatDay(i.date)}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {type === "remove-income" || type === "remove-expense" || type === "change-amount" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-rule">{type === "remove-income" ? "Which income" : type === "remove-expense" ? "Which expense" : "Which income or expense"}</Label>
          <select id="wi-rule" className={selectClass} value={pickedRule} onChange={(e) => setPickedRule(e.target.value)}>
            <option value="">Choose…</option>
            {(type === "remove-income" ? rules.filter((r) => r.ruleType === "income") : type === "remove-expense" ? rules.filter((r) => r.ruleType === "expense") : rules).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {type === "change-reservation" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-commitment">Commitment</Label>
          <select id="wi-commitment" className={selectClass} value={commitmentId} onChange={(e) => setCommitmentId(e.target.value)}>
            {snapshot.commitments.length === 0 ? <option value="">No commitments yet</option> : null}
            {snapshot.commitments.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {needsAccount ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-account">Account</Label>
          <select id="wi-account" className={selectClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {snapshot.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {needsAmount ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-amount">
            {type === "change-amount" ? "New amount" : type === "change-reservation" ? "Amount to hold" : type === "change-buffer" ? "New buffer" : "Amount"} ({amountCurrency})
          </Label>
          <Input id="wi-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
      ) : null}

      {type === "add-expense" || type === "add-income" || type === "delay-income" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-date">{type === "delay-income" ? "New date" : "When"}</Label>
          <Input id="wi-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      ) : null}

      {type === "add-income" ? (
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input type="checkbox" className="size-5 accent-[var(--brand-primary)]" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} />
          Every month from then
        </label>
      ) : null}

      {type === "change-mode" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="wi-mode">Count</Label>
          <select id="wi-mode" className={selectClass} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="cautious">Confirmed income only</option>
            <option value="expected">Confirmed and estimated</option>
            <option value="optimistic">Everything, including uncertain</option>
          </select>
          <p className="text-[0.8125rem] text-ink-2">This changes the chart only. Safe-to-Spend always counts confirmed income.</p>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="secondary" className="self-start">
        Add to scenario
      </Button>
    </form>
  );
}
