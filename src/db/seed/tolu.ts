// "Tolu", the guest demo profile: a freelancer with a naira current account, savings and a USD domiciliary
// account. Pure and deterministic (no clock, no randomness) so it can be tested and re-run safely.
// Amounts are whole units, in minor units: 100 per naira or dollar.

export const TOLU_EMAIL = "tolu@float.test";

export type SeedKind = "income" | "expense" | "transfer_in" | "transfer_out" | "adjustment";

export interface SeedTransaction {
  date: string;
  amountMinor: number;
  kind: SeedKind;
  description: string;
  /** Pairs the two legs of a transfer; the runner turns it into a transfer_group_id. */
  transferKey?: string;
}

type AccountKey = "current" | "savings" | "domiciliary";

export interface SeedAccount {
  key: AccountKey;
  name: string;
  type: "bank" | "savings" | "foreign";
  currency: "NGN" | "USD";
  includeInForecast: boolean;
  transactions: SeedTransaction[];
}

// Schedules are stored as RFC 5545 text. The runner (plain Node) can't import the engine, so the text is
// written here and tolu.test.ts checks every string is exactly what the engine writes and reads.
const ical = (iso: string) => iso.replaceAll("-", "");
const once = (iso: string) => `DTSTART;VALUE=DATE:${ical(iso)}`;
const weekly = (start: string) => `DTSTART;VALUE=DATE:${ical(start)}\nRRULE:FREQ=WEEKLY`;
function monthly(start: string, end?: string) {
  const day = Number(start.slice(8, 10));
  const days = day <= 28 ? `BYMONTHDAY=${day}` : `BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(",")};BYSETPOS=-1`;
  return `DTSTART;VALUE=DATE:${ical(start)}\nRRULE:FREQ=MONTHLY;${days}${end ? `;UNTIL=${ical(end)}` : ""}`;
}

export interface SeedIncome {
  key: string;
  name: string;
  account: AccountKey;
  amountMinor: number;
  certainty: "confirmed" | "estimated" | "uncertain";
  rrule: string;
}

export interface SeedExpense {
  key: string;
  name: string;
  account: AccountKey;
  amountMinor: number;
  kind: "bill" | "subscription" | "debt" | "variable" | "planned" | "one_time";
  category: string;
  rrule: string;
}

function shiftDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const naira = (n: number) => n * 100;

export function buildToluSeed(today: string) {
  const ago = (days: number) => shiftDays(today, -days);
  const start = ago(30);

  const current: SeedTransaction[] = [
    { date: start, amountMinor: naira(310_000), kind: "adjustment", description: "Opening balance" },
    { date: ago(28), amountMinor: naira(-150_000), kind: "expense", description: "Rent reserve" },
    { date: ago(26), amountMinor: naira(420_000), kind: "income", description: "Design retainer, Lagos studio" },
    { date: ago(24), amountMinor: naira(-18_500), kind: "expense", description: "Internet and phone" },
    { date: ago(21), amountMinor: naira(-64_000), kind: "expense", description: "Groceries and household" },
    { date: ago(18), amountMinor: naira(-75_000), kind: "expense", description: "Loan repayment" },
    { date: ago(15), amountMinor: naira(-100_000), kind: "transfer_out", description: "Transfer to Savings", transferKey: "savings-top-up" },
    { date: ago(12), amountMinor: naira(185_000), kind: "income", description: "Brand identity project, deposit" },
    { date: ago(9), amountMinor: naira(-42_000), kind: "expense", description: "Electricity and generator fuel" },
    { date: ago(6), amountMinor: naira(-12_500), kind: "expense", description: "Software subscriptions" },
    { date: ago(3), amountMinor: naira(-28_000), kind: "expense", description: "Transport" },
  ];

  const savings: SeedTransaction[] = [
    { date: start, amountMinor: naira(240_000), kind: "adjustment", description: "Opening balance" },
    { date: ago(15), amountMinor: naira(100_000), kind: "transfer_in", description: "Transfer from Current account", transferKey: "savings-top-up" },
  ];

  const domiciliary: SeedTransaction[] = [
    { date: start, amountMinor: 120_000, kind: "adjustment", description: "Opening balance" },
    { date: ago(20), amountMinor: 85_000, kind: "income", description: "Client B, USD invoice" },
    { date: ago(8), amountMinor: -9_900, kind: "expense", description: "Design tool annual plan" },
  ];

  const accounts: SeedAccount[] = [
    { key: "current", name: "Current account", type: "bank", currency: "NGN", includeInForecast: true, transactions: current },
    // An emergency fund: kept out of forecasts so Safe-to-Spend never counts it (FLT-ACC-06).
    { key: "savings", name: "Savings", type: "savings", currency: "NGN", includeInForecast: false, transactions: savings },
    { key: "domiciliary", name: "Domiciliary (USD)", type: "foreign", currency: "USD", includeInForecast: true, transactions: domiciliary },
  ];

  const ahead = (days: number) => shiftDays(today, days);

  // Four sources of mixed certainty: two clients, a retainer and a one-off (PRD demo data).
  const incomes: SeedIncome[] = [
    { key: "retainer", name: "Design retainer, Lagos studio", account: "current", amountMinor: naira(420_000), certainty: "confirmed", rrule: monthly(ago(26)) },
    { key: "brand", name: "Brand identity project, balance", account: "current", amountMinor: naira(250_000), certainty: "estimated", rrule: once(ago(3)) },
    { key: "client-b", name: "Client B, USD invoice", account: "domiciliary", amountMinor: 85_000, certainty: "estimated", rrule: monthly(ago(20)) },
    { key: "workshop", name: "Workshop fee", account: "current", amountMinor: naira(80_000), certainty: "uncertain", rrule: once(ahead(30)) },
  ];

  const expenses: SeedExpense[] = [
    { key: "rent", name: "Rent renewal", account: "current", amountMinor: naira(600_000), kind: "bill", category: "Housing", rrule: once(ahead(45)) },
    { key: "internet", name: "Internet and phone", account: "current", amountMinor: naira(18_500), kind: "bill", category: "Utilities", rrule: monthly(ago(24)) },
    { key: "power", name: "Electricity and generator fuel", account: "current", amountMinor: naira(42_000), kind: "variable", category: "Utilities", rrule: monthly(ago(9)) },
    { key: "groceries", name: "Groceries and household", account: "current", amountMinor: naira(64_000), kind: "variable", category: "Food", rrule: monthly(ago(21)) },
    { key: "transport", name: "Transport", account: "current", amountMinor: naira(7_000), kind: "variable", category: "Transport", rrule: weekly(ago(3)) },
    { key: "software", name: "Software subscriptions", account: "current", amountMinor: naira(12_500), kind: "subscription", category: "Work", rrule: monthly(ago(6)) },
    { key: "streaming", name: "Streaming", account: "current", amountMinor: naira(4_400), kind: "subscription", category: "Leisure", rrule: monthly(ago(11)) },
    { key: "loan", name: "Loan repayment", account: "current", amountMinor: naira(75_000), kind: "debt", category: "Debt", rrule: monthly(ago(18), ahead(150)) },
  ];

  // Rent reserved from the current account; paying the renewal draws on it first (FLT-COM-02).
  const commitments = [
    { key: "rent", name: "Rent", targetMinor: naira(600_000), targetDate: ahead(45), linkedExpense: "rent", reservations: [{ account: "current" as AccountKey, amountMinor: naira(250_000) }] },
  ];

  // The late payment: the brand project balance was due three days ago and is now expected later.
  const occurrences = [{ ruleType: "income" as const, rule: "brand", scheduledDate: ago(3), status: "late" as const, actualDate: ahead(12) }];

  const rates = [{ from: "USD", to: "NGN", rate: "1520.00000000", effectiveDate: ago(2), sourceNote: "Bank app rate" }];

  // Scenario changes refer to rules by key; the runner swaps in the real ids.
  const scenarios = [
    { name: "New laptop", changes: [{ type: "add-expense", name: "New laptop", accountId: "@account:current", amount: { amountMinor: naira(1_200_000), currency: "NGN" }, date: today }] },
    { name: "Client pays late", changes: [{ type: "delay-income", incomeId: "@income:brand", scheduledDate: ago(3), newDate: ahead(40) }] },
  ];

  return {
    user: { email: TOLU_EMAIL, name: "Tolu", bufferMinor: naira(50_000), timezone: "Africa/Lagos", baseCurrency: "NGN" },
    accounts,
    incomes,
    expenses,
    commitments,
    occurrences,
    rates,
    scenarios,
  };
}
