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

export interface SeedAccount {
  key: "current" | "savings" | "domiciliary";
  name: string;
  type: "bank" | "savings" | "foreign";
  currency: "NGN" | "USD";
  transactions: SeedTransaction[];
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
    { key: "current", name: "Current account", type: "bank", currency: "NGN", transactions: current },
    { key: "savings", name: "Savings", type: "savings", currency: "NGN", transactions: savings },
    { key: "domiciliary", name: "Domiciliary (USD)", type: "foreign", currency: "USD", transactions: domiciliary },
  ];
  return { user: { email: TOLU_EMAIL, name: "Tolu" }, accounts };
}
