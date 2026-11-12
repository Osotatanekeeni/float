import Papa from "papaparse";
import { isCalendarDate, parseMajor } from "@float/engine";

export type DateFormat = "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";

export type AmountMapping =
  | { kind: "signed"; column: number }
  | { kind: "split"; debit: number; credit: number };

export interface Mapping {
  date: number;
  description?: number;
  amount: AmountMapping;
  dateFormat: DateFormat;
}

export type ParsedCsv = { ok: true; headers: string[]; rows: string[][] } | { ok: false; reason: "empty" | "unreadable" };

export interface PreviewRow {
  /** 1-based position among the data rows, so errors can point at the file. */
  row: number;
  status: "new" | "duplicate" | "invalid";
  reason?: "date" | "amount";
  date?: string;
  amountMinor?: number;
  description?: string;
  fingerprint?: string;
}

export function parseCsv(text: string): ParsedCsv {
  const result = Papa.parse<string[]>(text.replace(/^﻿/, ""), {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t", "|"],
  });
  const [headerRow, ...rows] = result.data;
  if (!headerRow || rows.length === 0) return { ok: false, reason: "empty" };
  const headers = headerRow.map((h) => h.trim());
  if (headers.length < 2 || rows.some((r) => r.length !== headers.length)) return { ok: false, reason: "unreadable" };
  return { ok: true, headers, rows };
}

export function detectDateFormat(samples: readonly string[]): DateFormat {
  const values = samples.map((s) => s.trim()).filter(Boolean);
  if (values.length > 0 && values.every((v) => /^\d{4}-\d{2}-\d{2}/.test(v))) return "YYYY-MM-DD";
  const parts = values.map((v) => v.split(/[/.-]/).map(Number));
  if (parts.some((p) => p[1] > 12)) return "MM/DD/YYYY";
  return "DD/MM/YYYY"; // day-first also wins when every sample is ambiguous
}

export function detectMapping(headers: readonly string[], rows: readonly string[][]): Mapping | undefined {
  const find = (pattern: RegExp, skip: readonly number[] = []) =>
    headers.findIndex((h, i) => !skip.includes(i) && pattern.test(h));
  const date = find(/date/i);
  if (date === -1) return undefined;
  const debit = find(/debit|withdraw|money out|paid out/i);
  const credit = find(/credit|deposit|money in|paid in/i);
  const signed = find(/amount/i);
  const amount: AmountMapping | undefined =
    debit !== -1 && credit !== -1 ? { kind: "split", debit, credit } : signed !== -1 ? { kind: "signed", column: signed } : undefined;
  if (!amount) return undefined;
  const description = find(/desc|narrat|detail|memo|reference|particular/i, [date]);
  return {
    date,
    ...(description !== -1 && { description }),
    amount,
    dateFormat: detectDateFormat(rows.slice(0, 50).map((r) => r[date] ?? "")),
  };
}

/** Exact major-unit text to minor units. Undefined for blanks, text and too many decimals. */
export function parseAmount(raw: string, currency: string): number | undefined {
  let text = raw.replace(/[₦$€£\s]/g, "");
  if (!text) return undefined;
  const bracketed = /^\(.*\)$/.test(text);
  if (bracketed) text = text.slice(1, -1);
  try {
    const value = parseMajor(text.replace(/^\+/, ""), currency).amountMinor;
    return bracketed ? -value : value;
  } catch {
    return undefined;
  }
}

export function parseDate(raw: string, format: DateFormat): string | undefined {
  const text = raw.trim();
  let iso: string;
  if (format === "YYYY-MM-DD") {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (!m) return undefined;
    iso = `${m[1]}-${m[2]}-${m[3]}`;
  } else {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
    if (!m) return undefined;
    const [day, month] = format === "DD/MM/YYYY" ? [m[1], m[2]] : [m[2], m[1]];
    iso = `${m[3]}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return isCalendarDate(iso) ? iso : undefined;
}

/** Same date, amount and description (ignoring case and spacing) means the same transaction. */
export function fingerprint(date: string, amountMinor: number, description: string): string {
  return `${date}|${amountMinor}|${description.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

function rowAmount(row: readonly string[], mapping: AmountMapping, currency: string): number | undefined {
  if (mapping.kind === "signed") return parseAmount(row[mapping.column] ?? "", currency);
  const debit = parseAmount(row[mapping.debit] ?? "", currency);
  const credit = parseAmount(row[mapping.credit] ?? "", currency);
  if (debit !== undefined && debit !== 0) return -Math.abs(debit);
  if (credit !== undefined && credit !== 0) return Math.abs(credit);
  return debit ?? credit;
}

/**
 * Previews the import. A row is a duplicate when the account already holds a transaction with the
 * same fingerprint; identical rows in the file are only flagged as many times as already exist.
 */
export function buildPreview(
  rows: readonly string[][],
  mapping: Mapping,
  currency: string,
  existing: ReadonlyMap<string, number>,
): PreviewRow[] {
  const remaining = new Map(existing);
  return rows.map((cells, index) => {
    const row = index + 1;
    const date = parseDate(cells[mapping.date] ?? "", mapping.dateFormat);
    if (!date) return { row, status: "invalid", reason: "date" };
    const amountMinor = rowAmount(cells, mapping.amount, currency);
    if (amountMinor === undefined) return { row, status: "invalid", reason: "amount" };
    const description = (mapping.description === undefined ? "" : cells[mapping.description] ?? "").trim();
    const key = fingerprint(date, amountMinor, description);
    const left = remaining.get(key) ?? 0;
    if (left > 0) remaining.set(key, left - 1);
    return { row, status: left > 0 ? "duplicate" : "new", date, amountMinor, description, fingerprint: key };
  });
}
