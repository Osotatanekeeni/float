"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { CURRENCY_CODES } from "@float/engine";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { accountTypes, createAccountSchema } from "@/lib/schemas/accounts";
import { typeLabels } from "./accounts-list";

type FormValues = z.input<typeof createAccountSchema>;

const selectClass =
  "min-h-11 w-full rounded-input border border-line-strong bg-surface px-3 text-base text-ink md:text-sm aria-[invalid=true]:border-status-shortfall-ink";

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-[0.8125rem] text-status-shortfall-ink">
      {message}
    </p>
  ) : null;
}

export function AccountForm({ onCreated }: { onCreated: () => void }) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(createAccountSchema),
    defaultValues: { name: "", type: "bank", currency: "NGN", openingBalance: "" },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/accounts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...values, openingBalance: values.openingBalance || "0" }),
        });
        if (res.ok) return onCreated();
        const data = (await res.json().catch(() => null)) as { fields?: Record<string, string> } | null;
        const fields = Object.entries(data?.fields ?? {});
        if (fields.length === 0) return setFormError("We could not save the account. Try again.");
        for (const [field, message] of fields) setError(field as keyof FormValues, { message });
      } catch {
        setFormError("We could not save the account. Check your connection and try again.");
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Account name</Label>
        <Input id="name" autoComplete="off" aria-invalid={errors.name ? "true" : undefined} aria-describedby={errors.name ? "name-error" : undefined} {...register("name")} />
        <FieldError id="name-error" message={errors.name?.message} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="type">Type</Label>
        <select id="type" className={selectClass} {...register("type")}>
          {accountTypes.map((type) => (
            <option key={type} value={type}>
              {typeLabels[type]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="currency">Currency</Label>
        <select id="currency" className={selectClass} aria-invalid={errors.currency ? "true" : undefined} {...register("currency")}>
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        <FieldError id="currency-error" message={errors.currency?.message} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="openingBalance">Opening balance (optional)</Label>
        <Input
          id="openingBalance"
          inputMode="decimal"
          placeholder="0"
          aria-invalid={errors.openingBalance ? "true" : undefined}
          aria-describedby={errors.openingBalance ? "openingBalance-error" : undefined}
          {...register("openingBalance")}
        />
        <FieldError id="openingBalance-error" message={errors.openingBalance?.message} />
      </div>
      {formError ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {formError}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        Add account
      </Button>
    </form>
  );
}
