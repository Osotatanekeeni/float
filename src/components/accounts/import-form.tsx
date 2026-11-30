"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusPill } from "@/components/ui/status-pill";
import { formatMoney } from "@/lib/format-money";
import type { DateFormat, Mapping } from "@/lib/csv-import";

interface PreviewRow {
  row: number;
  status: "new" | "duplicate" | "invalid";
  reason?: "date" | "amount";
  date?: string;
  amountMinor?: number;
  description?: string;
}
interface Preview {
  mapping: Mapping;
  counts: { new: number; duplicate: number; invalid: number };
  rows: PreviewRow[];
}
interface ApiFailure {
  code?: string;
  message?: string;
  headers?: string[];
}

const selectClass = "min-h-11 w-full rounded-input border border-line-strong bg-surface px-3 text-base text-ink md:text-sm";
const SHOWN_ROWS = 100;

async function post(url: string, body: unknown): Promise<{ ok: true; data: unknown } | { ok: false; failure: ApiFailure }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    return res.ok ? { ok: true, data } : { ok: false, failure: (data ?? {}) as ApiFailure };
  } catch {
    return { ok: false, failure: { message: "We could not reach the server. Check your connection and try again." } };
  }
}

export function ImportForm({ accountId, currency, onDone }: { accountId: string; currency: string; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [headers, setHeaders] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dateCol, setDateCol] = useState("");
  const [descCol, setDescCol] = useState("");
  const [amountCol, setAmountCol] = useState("");
  const [dateFormat, setDateFormat] = useState<DateFormat>("DD/MM/YYYY");

  function runPreview(text: string, mapping?: Mapping) {
    setError(null);
    startTransition(async () => {
      const result = await post(`/api/accounts/${accountId}/import/preview`, { csv: text, ...(mapping && { mapping }) });
      if (result.ok) {
        setPreview(result.data as Preview);
        return setHeaders(null);
      }
      setPreview(null);
      if (result.failure.code === "mapping_required" && result.failure.headers) {
        setHeaders(result.failure.headers);
        return setError(result.failure.message ?? null);
      }
      setHeaders(null);
      setError(result.failure.message ?? "We could not read that file.");
    });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setCsv(text);
    setPreview(null);
    runPreview(text);
  }

  function previewWithMapping(event: React.FormEvent) {
    event.preventDefault();
    if (!csv || !headers) return;
    if (dateCol === "" || amountCol === "") return setError("Choose the date and amount columns.");
    runPreview(csv, {
      date: headers.indexOf(dateCol),
      ...(descCol !== "" && { description: headers.indexOf(descCol) }),
      amount: { kind: "signed", column: headers.indexOf(amountCol) },
      dateFormat,
    });
  }

  function confirm() {
    if (!csv || !preview) return;
    setError(null);
    startTransition(async () => {
      const result = await post(`/api/accounts/${accountId}/import`, { csv, mapping: preview.mapping });
      if (result.ok) return onDone();
      setError(result.failure.message ?? "We could not import the file.");
    });
  }

  const fresh = preview?.counts.new ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="csv">CSV file</Label>
        <Input id="csv" type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} className="py-2" />
        <p className="text-[0.8125rem] text-ink-2">Export it from your bank. Nothing is saved until you confirm.</p>
      </div>

      {error ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {error}
        </p>
      ) : null}

      {headers ? (
        <form onSubmit={previewWithMapping} className="flex flex-col gap-3">
          {[
            ["Date column", dateCol, setDateCol, false],
            ["Description column", descCol, setDescCol, true],
            ["Amount column", amountCol, setAmountCol, false],
          ].map(([label, value, set, optional]) => (
            <div key={label as string} className="flex flex-col gap-1.5">
              <Label htmlFor={label as string}>{label as string}</Label>
              <select id={label as string} className={selectClass} value={value as string} onChange={(e) => (set as (v: string) => void)(e.target.value)}>
                <option value="">{optional ? "None" : "Select a column"}</option>
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="dateFormat">Date format</Label>
            <select id="dateFormat" className={selectClass} value={dateFormat} onChange={(e) => setDateFormat(e.target.value as DateFormat)}>
              <option value="DD/MM/YYYY">Day / month / year</option>
              <option value="MM/DD/YYYY">Month / day / year</option>
              <option value="YYYY-MM-DD">Year-month-day</option>
            </select>
          </div>
          <Button type="submit" loading={pending}>
            Preview
          </Button>
        </form>
      ) : null}

      {preview ? (
        <>
          <div className="flex flex-wrap gap-2">
            <StatusPill state="income">{preview.counts.new} new</StatusPill>
            <StatusPill state="planned">{preview.counts.duplicate} already in this account</StatusPill>
            {preview.counts.invalid > 0 ? <StatusPill state="caution">{preview.counts.invalid} could not be read</StatusPill> : null}
          </div>
          <ul className="flex flex-col gap-2">
            {preview.rows.slice(0, SHOWN_ROWS).map((r) =>
              r.status === "invalid" ? (
                <li key={r.row} className="rounded-card border border-line bg-status-caution p-3 text-[0.8125rem] text-status-caution-ink">
                  Row {r.row}: the {r.reason === "date" ? "date" : "amount"} could not be read
                </li>
              ) : (
                <li key={r.row} className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{r.description || "No description"}</p>
                    <p className="text-[0.8125rem] text-ink-2">
                      {r.date}
                      {r.status === "duplicate" ? " · " : ""}
                      {r.status === "duplicate" ? <span>Already in this account</span> : null}
                    </p>
                  </div>
                  <p className="money text-sm font-semibold text-ink">{formatMoney(r.amountMinor ?? 0, currency)}</p>
                </li>
              ),
            )}
          </ul>
          {preview.rows.length > SHOWN_ROWS ? <p className="text-[0.8125rem] text-ink-2">Showing the first {SHOWN_ROWS} rows. All new rows are imported.</p> : null}
          <Button size="lg" onClick={confirm} loading={pending} disabled={fresh === 0}>
            {fresh === 0 ? "Nothing new to import" : `Import ${fresh} new ${fresh === 1 ? "transaction" : "transactions"}`}
          </Button>
        </>
      ) : null}
    </div>
  );
}
