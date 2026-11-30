"use client";

import { ArrowLeftRight, ListPlus, PiggyBank } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { selectClass } from "@/components/rules/schedule-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { discardQueued, enqueue, listQueue, QUEUE_EVENT, type QueuedWrite } from "@/lib/offline/snapshot-store";
import { cn } from "@/lib/utils";

/** Quick add (PRD 3): amount, what, when, with everything else under "More options". */
/** Things added offline that the server hasn't confirmed yet (FLT-PWA-04): never shown as saved. */
function Waiting() {
  const [items, setItems] = useState<QueuedWrite[]>([]);
  const load = useCallback(() => void listQueue().then(setItems).catch(() => setItems([])), []);
  useEffect(() => {
    load();
    window.addEventListener(QUEUE_EVENT, load);
    return () => window.removeEventListener(QUEUE_EVENT, load);
  }, [load]);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="waiting-title" className="flex flex-col gap-2 rounded-card border border-dashed border-line-strong p-4">
      <h2 id="waiting-title" className="text-sm font-semibold text-ink">
        Waiting to sync ({items.length})
      </h2>
      <ul className="flex flex-col gap-2 text-sm">
        {items.map((w) => (
          <li key={w.id} className="flex items-start justify-between gap-2">
            <span className="flex flex-col">
              <span className="text-ink">{w.label}</span>
              <span className={w.error ? "text-[0.8125rem] text-status-caution-ink" : "text-[0.8125rem] text-ink-2"}>
                {w.error ? `Not added: ${w.error}` : "Not saved yet. It will be added when you're back online."}
              </span>
            </span>
            {w.error ? (
              <Button variant="ghost" onClick={() => void discardQueued(w.id)}>
                Discard
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function QuickAdd({ accounts, today, offline }: { accounts: { id: string; name: string; currency: string }[]; today: string; offline?: boolean }) {
  const router = useRouter();
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [amount, setAmount] = useState("");
  const [what, setWhat] = useState("");
  const [when, setWhen] = useState(today);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [more, setMore] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? "";

  const submit = () =>
    startTransition(async () => {
      setMessage(null);
      if (!amount.trim() || !what.trim()) return setMessage({ ok: false, text: "Enter an amount and what it is for." });
      const common = { name: what.trim(), accountId, amount, schedule: { kind: "once", date: when } };
      const url = direction === "out" ? "/api/expenses" : "/api/income";
      const body = direction === "out" ? { ...common, kind: "one_time" } : { ...common, certainty: "confirmed" };
      // One key per entry from the first attempt: if the reply is lost and it is queued, the replay is a no-op.
      const id = crypto.randomUUID();
      const label = `${direction === "out" ? "Money out" : "Money in"}: ${amount.trim()} ${currency}, ${what.trim()}`;
      const queue = async () => {
        await enqueue({ id, url, body, label, queuedAt: new Date().toISOString() });
        setMessage({ ok: true, text: "You're offline, so this is kept on this device and will be added when you reconnect. It isn't saved yet." });
        setAmount("");
        setWhat("");
      };
      if (offline || !navigator.onLine) return queue();
      let res: Response;
      try {
        res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": id }, body: JSON.stringify(body) });
      } catch {
        return queue();
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { message?: string; fields?: Record<string, string> } | null;
        return setMessage({ ok: false, text: Object.values(data?.fields ?? {})[0] ?? data?.message ?? "We could not add it." });
      }
      setMessage({ ok: true, text: `Added ${what.trim()}. Your forecast is updated.` });
      setAmount("");
      setWhat("");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div role="group" aria-label="Money in or out" className="grid grid-cols-2 gap-1 rounded-card bg-surface-2 p-1">
          {(["out", "in"] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={direction === d}
              onClick={() => setDirection(d)}
              className={cn("min-h-11 rounded-input text-sm font-semibold", direction === d ? "bg-surface text-ink shadow-card" : "text-ink-2")}
            >
              {d === "out" ? "Money out" : "Money in"}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="qa-amount">Amount ({currency})</Label>
          <Input id="qa-amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} className="money text-xl" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="qa-what">{direction === "out" ? "What for" : "From"}</Label>
          <Input id="qa-what" autoComplete="off" value={what} onChange={(e) => setWhat(e.target.value)} placeholder={direction === "out" ? "Generator repair" : "Client payment"} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="qa-when">When</Label>
          <Input id="qa-when" type="date" value={when} onChange={(e) => setWhen(e.target.value)} />
        </div>
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="min-h-11 self-start text-sm font-medium text-brand">
          {more ? "Fewer options" : "More options"}
        </button>
        {more ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="qa-account">Account</Label>
              <select id="qa-account" className={selectClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[0.8125rem] text-ink-2">
              Something that repeats?{" "}
              <Link href={direction === "out" ? "/expenses/new" : "/income/new"} className="font-medium text-brand underline-offset-4 hover:underline">
                Use the full form
              </Link>{" "}
              for schedules, {direction === "out" ? "kinds and categories" : "and how sure you are"}.
            </p>
          </div>
        ) : null}
        {message ? (
          <p role={message.ok ? "status" : "alert"} className={message.ok ? "rounded-input bg-status-available px-3 py-2 text-sm text-status-available-ink" : "rounded-input bg-status-caution px-3 py-2 text-sm text-status-caution-ink"}>
            {message.text}
          </p>
        ) : null}
        <Button type="submit" size="lg" loading={pending}>
          {direction === "out" ? "Add expense" : "Add income"}
        </Button>
      </form>

      <Waiting />

      {offline ? null : (
      <nav aria-label="Other things to add" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {[
          { href: "/accounts/transfer", label: "Move money", icon: ArrowLeftRight },
          { href: "/commitments/new", label: "Reserve money", icon: PiggyBank },
          { href: "/expenses/new", label: "Regular bill", icon: ListPlus },
        ].map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="flex min-h-12 items-center gap-3 rounded-card border border-line bg-surface px-4 text-sm font-medium text-ink">
            <Icon aria-hidden className="size-5 text-brand" />
            {label}
          </Link>
        ))}
      </nav>
      )}
    </div>
  );
}
