import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Scale, type LucideIcon } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/format-money";

export interface TransactionRow {
  id: string;
  date: string;
  amountMinor: number;
  kind: "income" | "expense" | "transfer_in" | "transfer_out" | "adjustment";
  description: string | null;
}

const kinds: Record<TransactionRow["kind"], { label: string; icon: LucideIcon }> = {
  income: { label: "Income", icon: ArrowDownLeft },
  expense: { label: "Expense", icon: ArrowUpRight },
  transfer_in: { label: "Transfer in", icon: ArrowLeftRight },
  transfer_out: { label: "Transfer out", icon: ArrowLeftRight },
  adjustment: { label: "Adjustment", icon: Scale },
};

// Calendar dates are plain strings; formatting through UTC keeps the day the same in every time zone.
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00Z`));

function signed(amountMinor: number, currency: string) {
  const text = formatMoney(amountMinor, currency);
  return amountMinor > 0 ? `+${text}` : text;
}

export function TransactionsList({ transactions, currency }: { transactions: TransactionRow[]; currency: string }) {
  if (transactions.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No transactions yet</CardTitle>
          <CardDescription>Income, expenses, transfers and balance corrections for this account will appear here.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {transactions.map((t) => {
        const { label, icon: Icon } = kinds[t.kind];
        return (
          <li key={t.id} className="flex items-center gap-3 rounded-card border border-line bg-surface p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{t.description || label}</p>
              <p className="text-[0.8125rem] text-ink-2">
                <span>{label}</span> · <time dateTime={t.date}>{formatDate(t.date)}</time>
              </p>
            </div>
            <p className="money text-sm font-semibold text-ink">{signed(t.amountMinor, currency)}</p>
          </li>
        );
      })}
    </ul>
  );
}
