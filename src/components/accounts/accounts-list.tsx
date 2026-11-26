import { Landmark, Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusPill } from "@/components/ui/status-pill";
import { formatMoney } from "@/lib/format-money";
import { AccountActions } from "./account-actions";

export interface AccountRow {
  id: string;
  name: string;
  type: "bank" | "savings" | "cash" | "foreign" | "other";
  currency: string;
  balanceMinor: number;
  includeInForecast: boolean;
  /** Held for commitments; the rest is available (FLT-COM-04). */
  reservedMinor?: number;
}

export const typeLabels: Record<AccountRow["type"], string> = {
  bank: "Current account",
  savings: "Savings",
  cash: "Cash",
  foreign: "Foreign currency",
  other: "Other",
};

export function AccountsList({ accounts }: { accounts: AccountRow[] }) {
  if (accounts.length === 0) {
    return (
      <Card>
        <CardHeader>
          <Landmark aria-hidden className="size-6 text-brand" />
          <CardTitle>No accounts yet</CardTitle>
          <CardDescription>Add the account you spend from. Float needs a balance to show what is safe to spend.</CardDescription>
        </CardHeader>
        <Button asChild>
          <Link href="/accounts/new">
            <Plus aria-hidden />
            Add an account
          </Link>
        </Button>
      </Card>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {accounts.map((account) => (
        <li key={account.id}>
          <Card>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold text-ink">
                  <Link href={`/accounts/${account.id}`} className="hover:underline">
                    {account.name}
                  </Link>
                </h2>
                <p className="text-[0.8125rem] text-ink-2">
                  {typeLabels[account.type]} · {account.currency}
                </p>
              </div>
              <p className="money text-xl font-semibold text-ink">{formatMoney(account.balanceMinor, account.currency)}</p>
            </div>
            {account.reservedMinor ? (
              <p className="mt-2 text-[0.8125rem] text-ink-2">
                Reserved <span className="money font-semibold text-ink">{formatMoney(account.reservedMinor, account.currency)}</span> · Available{" "}
                <span className={account.balanceMinor - account.reservedMinor < 0 ? "money font-semibold text-status-shortfall-ink" : "money font-semibold text-ink"}>
                  {formatMoney(account.balanceMinor - account.reservedMinor, account.currency)}
                </span>
              </p>
            ) : null}
            {account.includeInForecast ? null : (
              <StatusPill state="planned" className="mt-3">
                Not in forecasts
              </StatusPill>
            )}
            <AccountActions account={account} />
          </Card>
        </li>
      ))}
    </ul>
  );
}
