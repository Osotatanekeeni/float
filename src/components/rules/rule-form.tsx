"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { certainties, createExpenseSchema, createIncomeSchema, expenseKinds, scheduleSchema } from "@/lib/schemas/rules";
import { kindLabels } from "@/lib/rules/labels";
import { draftFor, draftFromSchedule, ScheduleFields, selectClass, toScheduleJson, type ScheduleDraft } from "./schedule-fields";
import type { ScheduleJson } from "@/lib/snapshot/types";

export interface AccountOption {
  id: string;
  name: string;
  currency: string;
}

// The shared schemas, minus the schedule (built separately) and with an optional, blankable category.
const incomeFields = createIncomeSchema.omit({ schedule: true });
const expenseFields = createExpenseSchema.omit({ schedule: true, category: true }).extend({ category: z.string().trim().max(40, "Use 40 characters or fewer") });
const formSchema = z.object({
  name: incomeFields.shape.name,
  accountId: incomeFields.shape.accountId,
  amount: incomeFields.shape.amount,
  certainty: z.enum(certainties),
  kind: expenseFields.shape.kind,
  category: expenseFields.shape.category,
});
type FormValues = z.infer<typeof formSchema>;

const certaintyCopy: Record<(typeof certainties)[number], { label: string; hint: string }> = {
  confirmed: { label: "Confirmed", hint: "Agreed and dated. Counted in Safe-to-Spend." },
  estimated: { label: "Estimated", hint: "Likely, but the amount or date may change." },
  uncertain: { label: "Uncertain", hint: "Might not happen." },
};

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-[0.8125rem] text-status-shortfall-ink">
      {message}
    </p>
  ) : null;
}

/** Add an income source or an expense (FLT-INC-01, 02, FLT-EXP-01). One form, two rule types. */
/** An existing rule to edit; the form then saves with PATCH instead of creating. */
export interface RuleInitial {
  id: string;
  name: string;
  accountId: string;
  amount: string;
  schedule: ScheduleJson;
  certainty?: (typeof certainties)[number];
  kind?: (typeof expenseKinds)[number];
  category?: string | null;
}

export function RuleForm({
  ruleType,
  accounts,
  today,
  onSaved,
  initial,
}: {
  ruleType: "income" | "expense";
  accounts: AccountOption[];
  today: string;
  onSaved: () => void;
  initial?: RuleInitial;
}) {
  const isIncome = ruleType === "income";
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ScheduleDraft>(() => (initial ? draftFromSchedule(initial.schedule, today) : draftFor(today)));
  const [scheduleError, setScheduleError] = useState<string | undefined>();
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: initial?.name ?? "",
      accountId: initial?.accountId ?? accounts[0]?.id ?? "",
      amount: initial?.amount ?? "",
      certainty: initial?.certainty ?? "confirmed",
      kind: initial?.kind ?? "bill",
      category: initial?.category ?? "",
    },
  });
  const accountId = useWatch({ control, name: "accountId" });
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? "";

  const onSubmit = handleSubmit((values) => {
    const schedule = scheduleSchema.safeParse(toScheduleJson(draft));
    setScheduleError(schedule.success ? undefined : schedule.error.issues[0]?.message);
    if (!schedule.success) return;
    const common = { name: values.name, accountId: values.accountId, amount: values.amount };
    const body = isIncome
      ? { ...common, certainty: values.certainty, schedule: toScheduleJson(draft) }
      : { ...common, kind: values.kind, ...(values.category && { category: values.category }), schedule: toScheduleJson(draft) };

    setFormError(null);
    startTransition(async () => {
      try {
        const collection = isIncome ? "/api/income" : "/api/expenses";
        const res = await fetch(initial ? `${collection}/${initial.id}` : collection, {
          method: initial ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.ok) return onSaved();
        const data = (await res.json().catch(() => null)) as { fields?: Record<string, string> } | null;
        const fields = Object.entries(data?.fields ?? {});
        if (fields.length === 0) return setFormError("We could not save it. Try again.");
        for (const [field, message] of fields) {
          if (field === "schedule") setScheduleError(message);
          else setError(field as keyof FormValues, { message });
        }
      } catch {
        setFormError("We could not save it. Check your connection and try again.");
      }
    });
  });

  const describedBy = (field: keyof FormValues) => (errors[field] ? `${field}-error` : undefined);

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Name</Label>
        <Input id="name" autoComplete="off" placeholder={isIncome ? "Design retainer" : "Rent"} aria-invalid={errors.name ? "true" : undefined} aria-describedby={describedBy("name")} {...register("name")} />
        <FieldError id="name-error" message={errors.name?.message} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="accountId">Account</Label>
        <select id="accountId" className={selectClass} aria-invalid={errors.accountId ? "true" : undefined} aria-describedby={describedBy("accountId")} {...register("accountId")}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
        <FieldError id="accountId-error" message={errors.accountId?.message} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="amount">Amount ({currency})</Label>
        <Input id="amount" inputMode="decimal" autoComplete="off" aria-invalid={errors.amount ? "true" : undefined} aria-describedby={describedBy("amount")} {...register("amount")} />
        <FieldError id="amount-error" message={errors.amount?.message} />
      </div>

      {isIncome ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">How sure are you?</legend>
          {certainties.map((c) => (
            <label key={c} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-input border border-line px-3 py-2.5 has-[:checked]:border-brand has-[:checked]:bg-brand-subtle">
              <input type="radio" value={c} className="mt-1 size-4 accent-[var(--brand-primary)]" {...register("certainty")} />
              <span className="flex flex-col">
                <span className="text-sm font-medium text-ink">{certaintyCopy[c].label}</span>
                <span className="text-[0.8125rem] text-ink-2">{certaintyCopy[c].hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="kind">Kind</Label>
            <select id="kind" className={selectClass} {...register("kind")}>
              {expenseKinds.map((k) => (
                <option key={k} value={k}>
                  {kindLabels[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="category">Category (optional)</Label>
            <Input id="category" autoComplete="off" aria-invalid={errors.category ? "true" : undefined} aria-describedby={describedBy("category")} {...register("category")} />
            <FieldError id="category-error" message={errors.category?.message} />
          </div>
        </div>
      )}

      <ScheduleFields draft={draft} onChange={setDraft} error={scheduleError} />

      {formError ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {formError}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending}>
        {initial ? "Save changes" : isIncome ? "Add income" : "Add expense"}
      </Button>
    </form>
  );
}
