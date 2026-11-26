import { PiggyBank, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CommitmentDto } from "@/db/repos/commitments";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import { CommitmentActions } from "./commitment-actions";

interface AccountInfo {
  id: string;
  name: string;
  currency: string;
  balanceMinor: number;
}

/** Commitments with calm progress (DESIGN.md 7.3): target, reserved, remaining; no guilt when incomplete. */
export function CommitmentList({ commitments, accounts, currency }: { commitments: CommitmentDto[]; accounts: AccountInfo[]; currency: string }) {
  if (commitments.length === 0) {
    return (
      <Card>
        <CardHeader>
          <PiggyBank aria-hidden className="size-6 text-brand" />
          <CardTitle>Nothing reserved yet</CardTitle>
          <CardDescription>
            Set money aside for rent, school fees or anything else that is coming. It stays in your account but leaves Safe-to-Spend at once.
          </CardDescription>
        </CardHeader>
        <Button asChild>
          <Link href="/commitments/new">
            <Plus aria-hidden />
            Reserve money
          </Link>
        </Button>
      </Card>
    );
  }

  // The PRD allows reserving more than an account holds, with a warning.
  const held = new Map<string, number>();
  for (const c of commitments) for (const h of c.holdings) held.set(h.accountId, (held.get(h.accountId) ?? 0) + h.amountMinor);
  const overReserved = accounts.filter((a) => (held.get(a.id) ?? 0) > a.balanceMinor);
  const options = accounts.map(({ id, name, currency: cur }) => ({ id, name, currency: cur }));

  return (
    <div className="flex flex-col gap-3">
      {overReserved.map((a) => (
        <p key={a.id} className="flex items-start gap-2 rounded-input bg-status-caution px-3 py-2 text-sm text-status-caution-ink">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          More is reserved from {a.name} than it holds ({formatMoney(held.get(a.id)!, a.currency)} reserved, {formatMoney(a.balanceMinor, a.currency)} in the account).
        </p>
      ))}
      <ul className="flex flex-col gap-3">
        {commitments.map((c) => {
          const percent = Math.min(100, Math.round((c.reservedMinor / c.targetMinor) * 100));
          const remaining = Math.max(0, c.targetMinor - c.reservedMinor);
          return (
            <li key={c.id}>
              <Card className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-semibold text-ink">{c.name}</h2>
                  <p className="text-sm text-ink-2">
                    {c.linkedExpense ? `Pays ${c.linkedExpense.name}` : "Not linked to a bill"}
                    {c.targetDate ? `, by ${formatDay(c.targetDate, { year: true })}` : ""}
                  </p>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${c.name}: reserved toward target`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  className="h-2 overflow-hidden rounded-full bg-surface-3"
                >
                  <div className="h-full rounded-full bg-sage" style={{ width: `${percent}%` }} />
                </div>
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  {[
                    ["Target", c.targetMinor],
                    ["Reserved", c.reservedMinor],
                    ["Remaining", remaining],
                  ].map(([label, minor]) => (
                    <div key={label} className="flex min-w-0 flex-col">
                      <dt className="text-xs text-ink-2">{label} </dt>
                      <dd className="money truncate font-semibold text-ink">{formatMoney(minor as number, currency)}</dd>
                    </div>
                  ))}
                </dl>
                {c.holdings.length ? (
                  <p className="text-[0.8125rem] text-ink-2">
                    Held in {c.holdings.map((h) => `${h.accountName}: ${formatMoney(h.amountMinor, h.currency)}`).join(", ")}
                  </p>
                ) : null}
                <CommitmentActions id={c.id} name={c.name} accounts={options} />
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
