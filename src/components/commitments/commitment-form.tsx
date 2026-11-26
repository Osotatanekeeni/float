"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { selectClass } from "@/components/rules/schedule-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCommitmentSchema } from "@/lib/schemas/commitments";

const formSchema = z.object({
  name: createCommitmentSchema.shape.name,
  target: createCommitmentSchema.shape.target,
  targetDate: z.string(),
  linkedExpenseRuleId: z.string(),
  reserve: z.record(z.string(), z.string()),
});
type FormValues = z.infer<typeof formSchema>;

/** Reserve money for a named commitment, from one or more accounts (FLT-COM-01), optionally paying a bill (FLT-COM-02). */
export function CommitmentForm({
  accounts,
  expenses,
  currency,
  onSaved,
}: {
  accounts: { id: string; name: string; currency: string }[];
  expenses: { id: string; name: string }[];
  currency: string;
  onSaved: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", target: "", targetDate: "", linkedExpenseRuleId: "", reserve: {} },
  });

  const onSubmit = handleSubmit((v) => {
    const body = {
      name: v.name,
      target: v.target,
      ...(v.targetDate && { targetDate: v.targetDate }),
      ...(v.linkedExpenseRuleId && { linkedExpenseRuleId: v.linkedExpenseRuleId }),
      reserve: accounts.filter((a) => v.reserve[a.id]?.trim()).map((a) => ({ accountId: a.id, amount: v.reserve[a.id].trim() })),
    };
    setFormError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/commitments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (res.ok) return onSaved();
        const data = (await res.json().catch(() => null)) as { fields?: Record<string, string> } | null;
        const fields = Object.entries(data?.fields ?? {});
        if (fields.length === 0) return setFormError("We could not save it. Try again.");
        for (const [field, message] of fields) {
          if (field === "name" || field === "target" || field === "targetDate" || field === "linkedExpenseRuleId") setError(field, { message });
          else setFormError(message);
        }
      } catch {
        setFormError("We could not save it. Check your connection and try again.");
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Name</Label>
        <Input id="name" autoComplete="off" placeholder="Rent" aria-invalid={errors.name ? "true" : undefined} aria-describedby={errors.name ? "name-error" : undefined} {...register("name")} />
        {errors.name ? (
          <p id="name-error" className="text-[0.8125rem] text-status-shortfall-ink">
            {errors.name.message}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="target">Target ({currency})</Label>
          <Input id="target" inputMode="decimal" aria-invalid={errors.target ? "true" : undefined} aria-describedby={errors.target ? "target-error" : undefined} {...register("target")} />
          {errors.target ? (
            <p id="target-error" className="text-[0.8125rem] text-status-shortfall-ink">
              {errors.target.message}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="targetDate">Needed by (optional)</Label>
          <Input id="targetDate" type="date" {...register("targetDate")} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="linkedExpenseRuleId">Pays this bill (optional)</Label>
        <select id="linkedExpenseRuleId" className={selectClass} {...register("linkedExpenseRuleId")}>
          <option value="">No bill</option>
          {expenses.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <p className="text-[0.8125rem] text-ink-2">When the bill is paid, it comes out of this reservation, so Safe-to-Spend doesn&apos;t drop twice.</p>
      </div>
      <fieldset className="flex flex-col gap-3 rounded-card border border-line p-4">
        <legend className="px-1 text-sm font-semibold text-ink">Reserve now (optional)</legend>
        {accounts.map((a) => (
          <div key={a.id} className="flex flex-col gap-1.5">
            <Label htmlFor={`reserve-${a.id}`}>Reserve from {a.name}</Label>
            <Input id={`reserve-${a.id}`} inputMode="decimal" placeholder={`0 ${a.currency}`} {...register(`reserve.${a.id}`)} />
          </div>
        ))}
      </fieldset>
      {formError ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {formError}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        Reserve money
      </Button>
    </form>
  );
}
