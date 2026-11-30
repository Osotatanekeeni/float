import type { ZodType } from "zod";
import { parseMajor } from "@float/engine";

export interface ApiResult {
  status: number;
  body: unknown;
}

export const fail = (status: number, code: string, message: string, fields?: Record<string, string>): ApiResult => ({
  status,
  body: { code, message, ...(fields && { fields }) },
});

export const invalid = (fields: Record<string, string>) => fail(422, "validation_failed", "Check the highlighted fields", fields);

export function parseBody<T>(schema: ZodType<T>, input: unknown): { ok: true; data: T } | { ok: false; result: ApiResult } {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  return { ok: false, result: invalid(fields) };
}

export function toMinor(value: string, currency: string, field: string): { ok: true; minor: number } | { ok: false; result: ApiResult } {
  try {
    return { ok: true, minor: parseMajor(value, currency).amountMinor };
  } catch (error) {
    return { ok: false, result: invalid({ [field]: error instanceof Error ? error.message : "Enter a valid amount" }) };
  }
}

/** A positive amount, as rules and payments need (validation: amount > 0). */
export function toPositiveMinor(value: string, currency: string, field: string): ReturnType<typeof toMinor> {
  const parsed = toMinor(value, currency, field);
  if (parsed.ok && parsed.minor <= 0) return { ok: false, result: invalid({ [field]: "Enter an amount above zero" }) };
  return parsed;
}

// Keyset cursors on (created_at, id). created_at travels as Postgres text to keep its microseconds.
export const encodeCursor = (a: { cursorKey: string; id: string }) =>
  Buffer.from(JSON.stringify({ c: a.cursorKey, id: a.id })).toString("base64url");

export function decodeCursor(cursor: string): { createdAt: string; id: string } | undefined {
  try {
    const { c, id } = JSON.parse(Buffer.from(cursor, "base64url").toString());
    return typeof c === "string" && /^\d{4}-\d{2}-\d{2} [\d:.]+(\+|-)\d{2}(:\d{2})?$/.test(c) && /^[0-9a-f-]{36}$/.test(id) ? { createdAt: c, id } : undefined;
  } catch {
    return undefined;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids come from the URL; a malformed one is "not found", never a database error. */
export const isUuid = (value: string) => UUID.test(value);
