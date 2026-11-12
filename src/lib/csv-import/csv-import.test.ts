import { describe, expect, it } from "vitest";
import { buildPreview, detectDateFormat, detectMapping, fingerprint, parseAmount, parseCsv, parseDate } from "./index";

const bank = `Date,Description,Debit,Credit,Balance
03/11/2026,"POS PURCHASE, SHOPRITE",12500.00,,402500.00
04/11/2026,TRANSFER FROM CLIENT A,,150000.00,552500.00
05/11/2026,Netflix,4500,,548000
`;

describe("parseCsv (unreadable files are an error, FLT-ACC-05)", () => {
  it("reads quoted commas and returns headers plus rows", () => {
    const parsed = parseCsv(bank);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.headers).toEqual(["Date", "Description", "Debit", "Credit", "Balance"]);
      expect(parsed.rows).toHaveLength(3);
      expect(parsed.rows[0][1]).toBe("POS PURCHASE, SHOPRITE");
    }
  });

  it("detects semicolon delimiters and strips a BOM", () => {
    const parsed = parseCsv("﻿Date;Amount;Narration\n2026-11-01;-500;Rent\n");
    expect(parsed).toMatchObject({ ok: true, headers: ["Date", "Amount", "Narration"] });
  });

  it("rejects empty files, header-only files and ragged rows", () => {
    expect(parseCsv("")).toMatchObject({ ok: false });
    expect(parseCsv("Date,Amount\n")).toMatchObject({ ok: false });
    expect(parseCsv("Date,Amount\n2026-11-01\n")).toMatchObject({ ok: false });
  });
});

describe("format detection", () => {
  it("detects day-first, month-first and ISO dates", () => {
    expect(detectDateFormat(["13/11/2026", "01/12/2026"])).toBe("DD/MM/YYYY");
    expect(detectDateFormat(["11/13/2026", "12/01/2026"])).toBe("MM/DD/YYYY");
    expect(detectDateFormat(["2026-11-13"])).toBe("YYYY-MM-DD");
  });

  it("defaults ambiguous dates to day-first", () => {
    expect(detectDateFormat(["01/02/2026"])).toBe("DD/MM/YYYY");
  });

  it("maps debit and credit columns", () => {
    const parsed = parseCsv(bank);
    if (!parsed.ok) throw new Error("fixture");
    expect(detectMapping(parsed.headers, parsed.rows)).toEqual({
      date: 0,
      description: 1,
      amount: { kind: "split", debit: 2, credit: 3 },
      dateFormat: "DD/MM/YYYY",
    });
  });

  it("maps a single signed amount column", () => {
    const parsed = parseCsv("Transaction Date,Narration,Amount\n2026-11-01,Rent,-50000\n");
    if (!parsed.ok) throw new Error("fixture");
    expect(detectMapping(parsed.headers, parsed.rows)).toMatchObject({ date: 0, description: 1, amount: { kind: "signed", column: 2 }, dateFormat: "YYYY-MM-DD" });
  });

  it("returns undefined when no date and amount columns can be found", () => {
    expect(detectMapping(["Foo", "Bar"], [["a", "b"]])).toBeUndefined();
  });
});

describe("values", () => {
  it("parses amounts exactly into minor units", () => {
    expect(parseAmount("1,234.50", "NGN")).toBe(123450);
    expect(parseAmount("₦12,500", "NGN")).toBe(1250000);
    expect(parseAmount("(450.00)", "NGN")).toBe(-45000);
    expect(parseAmount("-0.07", "USD")).toBe(-7);
    expect(parseAmount("", "NGN")).toBeUndefined();
    expect(parseAmount("abc", "NGN")).toBeUndefined();
    expect(parseAmount("1.234", "NGN")).toBeUndefined();
  });

  it("parses dates in the chosen format and rejects impossible ones", () => {
    expect(parseDate("03/11/2026", "DD/MM/YYYY")).toBe("2026-11-03");
    expect(parseDate("03/11/2026", "MM/DD/YYYY")).toBe("2026-03-11");
    expect(parseDate("31/02/2026", "DD/MM/YYYY")).toBeUndefined();
    expect(parseDate("nope", "YYYY-MM-DD")).toBeUndefined();
  });

  it("fingerprints ignore case and spacing in the description", () => {
    expect(fingerprint("2026-11-03", -1250000, "  POS  Purchase ")).toBe(fingerprint("2026-11-03", -1250000, "pos purchase"));
    expect(fingerprint("2026-11-03", -1, "a")).not.toBe(fingerprint("2026-11-04", -1, "a"));
  });
});

describe("buildPreview", () => {
  const parsed = parseCsv(bank);
  if (!parsed.ok) throw new Error("fixture");
  const mapping = detectMapping(parsed.headers, parsed.rows)!;

  it("turns debits negative and credits positive", () => {
    const preview = buildPreview(parsed.rows, mapping, "NGN", new Map());
    expect(preview.map((r) => [r.date, r.amountMinor, r.status])).toEqual([
      ["2026-11-03", -1250000, "new"],
      ["2026-11-04", 15000000, "new"],
      ["2026-11-05", -450000, "new"],
    ]);
  });

  it("flags rows with the same date, amount and description as existing ones", () => {
    const existing = new Map([[fingerprint("2026-11-03", -1250000, "POS PURCHASE, SHOPRITE"), 1]]);
    const preview = buildPreview(parsed.rows, mapping, "NGN", existing);
    expect(preview.map((r) => r.status)).toEqual(["duplicate", "new", "new"]);
  });

  it("only flags as many identical rows as already exist", () => {
    const rows = [["01/11/2026", "Coffee", "500", ""], ["01/11/2026", "Coffee", "500", ""], ["01/11/2026", "Coffee", "500", ""]];
    const m = { date: 0, description: 1, amount: { kind: "split" as const, debit: 2, credit: 3 }, dateFormat: "DD/MM/YYYY" as const };
    const existing = new Map([[fingerprint("2026-11-01", -50000, "Coffee"), 2]]);
    expect(buildPreview(rows, m, "NGN", existing).map((r) => r.status)).toEqual(["duplicate", "duplicate", "new"]);
  });

  it("marks unreadable rows invalid with a reason, keeping the row number", () => {
    const rows = [["99/99/2026", "Bad date", "1", ""], ["01/11/2026", "No amount", "", ""]];
    const m = { date: 0, description: 1, amount: { kind: "split" as const, debit: 2, credit: 3 }, dateFormat: "DD/MM/YYYY" as const };
    const preview = buildPreview(rows, m, "NGN", new Map());
    expect(preview).toMatchObject([
      { row: 1, status: "invalid", reason: "date" },
      { row: 2, status: "invalid", reason: "amount" },
    ]);
  });
});
