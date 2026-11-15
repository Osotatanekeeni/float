"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { transferSchema } from "@/lib/schemas/accounts";
import type { AccountRow } from "./accounts-list";

const selectClass =
  "min-h-11 w-full rounded-input border border-line-strong bg-surface px-3 text-base text-ink md:text-sm aria-[invalid=true]:border-status-shortfall-ink";

type Errors = Partial<Record<"fromAccountId" | "toAccountId" | "amount" | "rate" | "rateDate", string>>;

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-[0.8125rem] text-status-shortfall-ink">
      {message}
    </p>
  ) : null;
}

export function TransferForm({ accounts, onDone, today }: { accounts: AccountRow[]; onDone: () => void; today?: string }) {
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState(accounts[0]?.id ?? "");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [rate, setRate] = useState("");
  const [rateDate, setRateDate] = useState(today ?? new Date().toLocaleDateString("en-CA"));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const source = accounts.find((a) => a.id === from);
  const target = accounts.find((a) => a.id === to);
  const crossCurrency = Boolean(source && target && source.currency !== target.currency);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    const body = {
      fromAccountId: from,
      toAccountId: to,
      amount,
      ...(crossCurrency && { rate: { value: rate, effectiveDate: rateDate } }),
    };
    const parsed = transferSchema.safeParse(body);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] === "rate" ? "rate" : (issue.path[0] as keyof Errors);
        next[key] ??= issue.message;
      }
      return setErrors(next);
    }
    setErrors({});
    startTransition(async () => {
      try {
        const res = await fetch("/api/transfers", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.ok) return onDone();
        const data = (await res.json().catch(() => null)) as { fields?: Errors; message?: string } | null;
        if (data?.fields && Object.keys(data.fields).length > 0) return setErrors(data.fields);
        setFormError("We could not move the money. Try again.");
      } catch {
        setFormError("We could not move the money. Check your connection and try again.");
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="from">From</Label>
        <select id="from" className={selectClass} value={from} onChange={(e) => setFrom(e.target.value)} aria-invalid={errors.fromAccountId ? "true" : undefined}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
        <FieldError id="from-error" message={errors.fromAccountId} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="to">To</Label>
        <select
          id="to"
          className={selectClass}
          value={to}
          onChange={(e) => setTo(e.target.value)}
          aria-invalid={errors.toAccountId ? "true" : undefined}
          aria-describedby={errors.toAccountId ? "to-error" : undefined}
        >
          <option value="">Select an account</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
        <FieldError id="to-error" message={errors.toAccountId} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="amount">Amount{source ? ` (${source.currency})` : ""}</Label>
        <Input
          id="amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-invalid={errors.amount ? "true" : undefined}
          aria-describedby={errors.amount ? "amount-error" : undefined}
        />
        <FieldError id="amount-error" message={errors.amount} />
      </div>
      {crossCurrency && source && target ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rate">
              Exchange rate (1 {source.currency} = ? {target.currency})
            </Label>
            <Input
              id="rate"
              inputMode="decimal"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              aria-invalid={errors.rate ? "true" : undefined}
              aria-describedby={errors.rate ? "rate-error" : undefined}
            />
            <FieldError id="rate-error" message={errors.rate} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rateDate">Rate date</Label>
            <Input id="rateDate" type="date" value={rateDate} onChange={(e) => setRateDate(e.target.value)} />
          </div>
        </>
      ) : null}
      {formError ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {formError}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        Move money
      </Button>
    </form>
  );
}
