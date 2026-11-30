import type { expenseKinds } from "@/lib/schemas/rules";

// Plain data, shared by server and client components (a "use client" module can't export values to the server).
export const kindLabels: Record<(typeof expenseKinds)[number], string> = {
  bill: "Bill",
  subscription: "Subscription",
  debt: "Debt repayment",
  variable: "Variable (an estimate)",
  planned: "Planned purchase",
  one_time: "One-time",
};

export const certaintyLabels = { confirmed: "Confirmed", estimated: "Estimated", uncertain: "Uncertain" } as const;
