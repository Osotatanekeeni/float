import { toMajorString, money } from "@float/engine";

const formatters = new Map<string, Intl.NumberFormat>();

function formatterFor(currency: string) {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
      roundingMode: "halfEven",
      signDisplay: "negative", // no "-0"
    });
    formatters.set(currency, formatter);
  }
  return formatter;
}

/**
 * Whole units only: kobo and cents are never shown (CLAUDE.md, decided 2026-11-05). The exact decimal
 * string goes to Intl, so large amounts are not rounded through a float first.
 */
export function formatMoney(amountMinor: number, currency: string): string {
  return formatterFor(currency).format(toMajorString(money(amountMinor, currency)) as unknown as number);
}

/** "+₦150,000" for money in, "−₦30,000" (U+2212, not a hyphen) for money out. */
export function formatSignedMoney(amountMinor: number, currency: string): string {
  const magnitude = formatMoney(Math.abs(amountMinor), currency);
  return amountMinor > 0 ? `+${magnitude}` : amountMinor < 0 ? `−${magnitude}` : magnitude;
}
