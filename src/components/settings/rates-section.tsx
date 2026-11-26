"use client";

import { Trash2, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { selectClass } from "@/components/rules/schedule-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusPill } from "@/components/ui/status-pill";
import { formatDay } from "@/lib/format-date";
import { sendJson } from "@/lib/send-json";

export interface RateRow {
  id: string;
  from: string;
  to: string;
  rate: string;
  effectiveDate: string;
  sourceNote: string | null;
}

const trim = (rate: string) => (rate.includes(".") ? rate.replace(/0+$/, "").replace(/\.$/, "") : rate);

/** Exchange rates you enter yourself, each with its date (D5). Rates older than 7 days are flagged. */
export function RatesSection({ base, currencies, rates, today, staleBefore }: { base: string; currencies: string[]; rates: RateRow[]; today: string; staleBefore: string }) {
  const router = useRouter();
  const [from, setFrom] = useState(currencies[0] ?? "USD");
  const [rate, setRate] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const latest = (c: string) => rates.find((r) => r.from === c && r.to === base && r.effectiveDate <= today);

  const run = (task: () => ReturnType<typeof sendJson>, done?: () => void) =>
    startTransition(async () => {
      setError(null);
      const result = await task();
      if (!result.ok) return setError(result.message);
      done?.();
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      {currencies.length === 0 ? (
        <p className="text-sm text-ink-2">All your accounts are in {base}, so no rates are needed. Add one if you open a foreign-currency account.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {currencies.map((c) => {
            const r = latest(c);
            return (
              <li key={c} className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-line bg-surface px-3 py-2.5">
                {r ? (
                  <>
                    <span className="font-mono text-sm text-ink">
                      1 {c} = {trim(r.rate)} {base}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-ink-2">
                      from {formatDay(r.effectiveDate, { year: true })}
                      {r.sourceNote ? `, ${r.sourceNote}` : ""}
                      {r.effectiveDate < staleBefore ? <StatusPill state="caution">Older than a week</StatusPill> : null}
                    </span>
                  </>
                ) : (
                  <span className="flex items-center gap-2 text-sm text-status-caution-ink">
                    <TriangleAlert aria-hidden className="size-4" />
                    No {c} rate yet: accounts in {c} aren&apos;t counted in Safe-to-Spend.
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <form
        className="flex flex-col gap-3 rounded-card border border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => sendJson("/api/fx-rates", "POST", { from, rate, effectiveDate: date, ...(note.trim() && { sourceNote: note.trim() }) }),
            () => {
              setRate("");
              setNote("");
            },
          );
        }}
      >
        <h3 className="text-sm font-semibold text-ink">Add a rate</h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rate-from">Currency</Label>
            <select id="rate-from" className={selectClass} value={from} onChange={(e) => setFrom(e.target.value)}>
              {[...new Set([...currencies, "USD", "GBP", "EUR"])].filter((c) => c !== base).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rate-value">1 {from} in {base}</Label>
            <Input id="rate-value" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="1520" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rate-date">Rate date</Label>
            <Input id="rate-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rate-note">Source (optional)</Label>
            <Input id="rate-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bank app" />
          </div>
        </div>
        <Button type="submit" variant="secondary" loading={pending} className="self-start">
          Save rate
        </Button>
      </form>

      {error ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {error}
        </p>
      ) : null}

      {rates.length ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-medium text-brand">Rate history ({rates.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {rates.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 border-b border-line py-1.5">
                <span className="text-ink-2">
                  <span className="font-mono text-ink">
                    1 {r.from} = {trim(r.rate)} {r.to}
                  </span>{" "}
                  · {formatDay(r.effectiveDate, { year: true })}
                  {r.sourceNote ? ` · ${r.sourceNote}` : ""}
                </span>
                <Button variant="ghost" size="icon" aria-label={`Delete the ${r.from} rate from ${formatDay(r.effectiveDate, { year: true })}`} disabled={pending} onClick={() => run(() => sendJson(`/api/fx-rates/${r.id}`, "DELETE", {}))}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
