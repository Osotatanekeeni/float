"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendJson } from "@/lib/send-json";

export interface OccurrenceRef {
  ruleType: "income" | "expense";
  ruleId: string;
  scheduledDate: string;
  name: string;
  certainty?: "confirmed" | "estimated" | "uncertain";
}

/**
 * Record what happened to one occurrence (FLT-INC-04, FLT-EXP-02): the button equivalents of the
 * timeline's swipe. Received and paid record the money; the page then reloads the forecast.
 */
export function OccurrenceActions({ item }: { item: OccurrenceRef }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [askingDate, setAskingDate] = useState(false);
  const [newDate, setNewDate] = useState("");
  const [askingCertainty, setAskingCertainty] = useState(false);
  const [certainty, setCertainty] = useState(item.certainty ?? "confirmed");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const mark = (body: Record<string, string>) =>
    startTransition(async () => {
      setError(null);
      const result = await sendJson(`/api/occurrences/${item.ruleType}/${item.ruleId}/${item.scheduledDate}`, "PATCH", body);
      if (!result.ok) return setError(result.message);
      setOpen(false);
      setAskingDate(false);
      setAskingCertainty(false);
      router.refresh();
    });

  const actions =
    item.ruleType === "income"
      ? [
          { label: "Received", body: { status: "received" } },
          { label: "Missed", body: { status: "missed" } },
        ]
      : [
          { label: "Paid", body: { status: "paid" } },
          { label: "Skip", body: { status: "skipped" } },
        ];

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        aria-label={`Record ${item.name}`}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-brand"
      >
        Record
        <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div id={`${id}-panel`} className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <Button key={a.label} variant={a.label === "Received" || a.label === "Paid" ? "primary" : "outline"} disabled={pending} onClick={() => mark(a.body)}>
                {a.label}
              </Button>
            ))}
            <Button variant="outline" disabled={pending} onClick={() => setAskingDate(true)}>
              Late
            </Button>
            {item.ruleType === "income" ? (
              <Button variant="ghost" disabled={pending} onClick={() => setAskingCertainty(true)}>
                How sure?
              </Button>
            ) : null}
          </div>
          {askingCertainty ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                mark({ status: "expected", certainty });
              }}
            >
              <Label htmlFor={`${id}-certainty`}>How sure are you about this one payment?</Label>
              <select
                id={`${id}-certainty`}
                value={certainty}
                onChange={(e) => setCertainty(e.target.value as typeof certainty)}
                className="min-h-11 w-full rounded-input border border-line-strong bg-surface px-3 text-base text-ink md:text-sm"
              >
                <option value="confirmed">Confirmed (counted in Safe-to-Spend)</option>
                <option value="estimated">Estimated</option>
                <option value="uncertain">Uncertain</option>
              </select>
              <p className="text-[0.8125rem] text-ink-2">Only this payment changes; the income source keeps its usual certainty.</p>
              <Button type="submit" variant="secondary" loading={pending} className="self-start">
                Save
              </Button>
            </form>
          ) : null}
          {askingDate ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                mark({ status: "late", newDate });
              }}
            >
              <Label htmlFor={`${id}-date`}>New expected date</Label>
              <Input id={`${id}-date`} type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} required />
              <Button type="submit" variant="secondary" loading={pending} className="self-start">
                Save new date
              </Button>
            </form>
          ) : null}
          {error ? (
            <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
