import { ChevronRight, CircleCheck, Circle } from "lucide-react";
import Link from "next/link";
import type { Snapshot } from "@/lib/snapshot/types";
import { cn } from "@/lib/utils";

interface Step {
  label: string;
  hint: string;
  href: string;
  done: boolean;
  optional?: boolean;
}

export function setupSteps(snapshot: Snapshot): Step[] {
  const base = snapshot.settings.baseCurrency;
  const foreign = [...new Set(snapshot.accounts.map((a) => a.currency).filter((c) => c !== base))];
  const steps: Step[] = [
    { label: "Add the account you spend from", hint: "Its balance today is where Float starts.", href: "/accounts/new", done: snapshot.accounts.length > 0 },
    { label: "Add your income", hint: "Clients, retainers, salary, with how sure you are of each.", href: "/income/new", done: snapshot.incomes.length > 0 },
    { label: "Add your bills", hint: "Rent, power, data, subscriptions, repayments.", href: "/expenses/new", done: snapshot.expenses.length > 0 },
    { label: "Set a buffer", hint: "The least you always want to keep.", href: "/settings", done: snapshot.settings.bufferMinor > 0 },
    { label: "Reserve for big bills", hint: "Set rent or fees aside so you don't spend it.", href: "/commitments/new", done: snapshot.commitments.length > 0, optional: true },
  ];
  if (foreign.length) {
    steps.push({
      label: `Add your ${foreign.join(" and ")} rate`,
      hint: "So foreign-currency accounts count in Safe-to-Spend.",
      href: "/settings",
      done: foreign.every((c) => snapshot.rates.some((r) => r.from === c)),
    });
  }
  return steps;
}

/** The essentials are done: an account, some income or bills, and a buffer. */
export function setupComplete(snapshot: Snapshot) {
  return setupSteps(snapshot).every((s) => s.done || s.optional);
}

/** "Home before setup shows the onboarding checklist, not zeros" (PRD 3, states). */
export function SetupChecklist({ snapshot }: { snapshot: Snapshot }) {
  const steps = setupSteps(snapshot);
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  return (
    <section aria-labelledby="setup-title" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 md:p-5">
      <div className="flex flex-col gap-1">
        <h2 id="setup-title" className="text-section font-semibold text-ink">
          Set up Float
        </h2>
        <p className="text-sm text-ink-2">
          {done} of {steps.length} done. A few minutes now and Safe-to-Spend can look 90 days ahead.
        </p>
      </div>
      <div role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done} className="h-2 overflow-hidden rounded-full bg-surface-3">
        <div className="h-full rounded-full bg-sage" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="flex flex-col gap-1">
        {steps.map((s) => (
          <li key={s.label}>
            <Link
              href={s.href}
              className={cn("flex min-h-12 items-start gap-3 rounded-input px-2 py-2", s === next ? "bg-brand-subtle" : "")}
              aria-current={s === next ? "step" : undefined}
            >
              {s.done ? <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-status-available-ink" /> : <Circle aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-2" />}
              <span className="flex flex-1 flex-col">
                <span className={cn("text-sm font-medium", s.done ? "text-ink-2 line-through" : "text-ink")}>
                  {s.label}
                  {s.optional ? " (optional)" : ""}
                  <span className="sr-only">{s.done ? ", done" : ", to do"}</span>
                </span>
                {s.done ? null : <span className="text-[0.8125rem] text-ink-2">{s.hint}</span>}
              </span>
              {s.done ? null : <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0 text-brand" />}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
