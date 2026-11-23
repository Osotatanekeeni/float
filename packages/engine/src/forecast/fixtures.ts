import { calendarDate as d } from "../dates";
import { money } from "../money";
import type { ForecastInput } from "./types";

const ngn = (major: number) => money(major * 100, "NGN");

/**
 * The PRD's worked example (section 2.5): Nov 5, buffer ₦50,000, ₦500,000 with ₦200,000 reserved
 * for rent. Lowest point ₦217,000 on Nov 22; Safe-to-Spend ₦167,000, ₦8,350 a day for 20 days.
 */
export function workedExample(): ForecastInput {
  return {
    today: d("2026-11-05"),
    baseCurrency: "NGN",
    buffer: ngn(50_000),
    accounts: [{ id: "current", balance: ngn(500_000), includeInForecast: true }],
    rates: [],
    commitments: [{ id: "rent", linkedExpenseRuleId: "rent" }],
    reservations: [{ commitmentId: "rent", accountId: "current", amount: ngn(200_000) }],
    incomes: [
      { id: "freelance", name: "Freelance payment", accountId: "current", amount: ngn(150_000), schedule: { kind: "once", date: d("2026-11-10") }, certainty: "estimated" },
      { id: "salary", name: "Salary", accountId: "current", amount: ngn(400_000), schedule: { kind: "once", date: d("2026-11-25") }, certainty: "confirmed" },
    ],
    expenses: [
      { id: "electricity", name: "Electricity", accountId: "current", amount: ngn(20_000), schedule: { kind: "once", date: d("2026-11-07") } },
      { id: "subscription", name: "Subscription", accountId: "current", amount: ngn(8_000), schedule: { kind: "once", date: d("2026-11-15") } },
      { id: "rent", name: "Rent", accountId: "current", amount: ngn(200_000), schedule: { kind: "once", date: d("2026-11-19") } },
      { id: "internet", name: "Internet", accountId: "current", amount: ngn(25_000), schedule: { kind: "once", date: d("2026-11-20") } },
      { id: "loan", name: "Loan repayment", accountId: "current", amount: ngn(30_000), schedule: { kind: "once", date: d("2026-11-22") } },
    ],
  };
}
