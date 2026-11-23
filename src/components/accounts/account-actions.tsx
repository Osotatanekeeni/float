"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AccountRow } from "./accounts-list";

async function send(url: string, method: string, body: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => null)) as { message?: string; fields?: Record<string, string> } | null;
    return { ok: false, message: Object.values(data?.fields ?? {})[0] ?? data?.message ?? "Something went wrong" };
  } catch {
    return { ok: false, message: "We could not reach the server. Check your connection and try again." };
  }
}

export function AccountActions({ account }: { account: AccountRow }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [correcting, setCorrecting] = useState(false);
  const [balance, setBalance] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The box flips at once and goes back if the save fails. When the server's value arrives (after
  // router.refresh) it replaces the local one: state derived from a prop, adjusted during render.
  const [included, setIncluded] = useState(account.includeInForecast);
  const [seenProp, setSeenProp] = useState(account.includeInForecast);
  if (account.includeInForecast !== seenProp) {
    setSeenProp(account.includeInForecast);
    setIncluded(account.includeInForecast);
  }

  const run = (task: () => Promise<{ ok: true } | { ok: false; message: string }>, done?: () => void, revert?: () => void) =>
    startTransition(async () => {
      setError(null);
      const result = await task();
      if (!result.ok) {
        revert?.();
        return setError(result.message);
      }
      done?.();
      router.refresh();
    });

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
      <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="size-5 accent-[var(--brand-primary)]"
          checked={included}
          onChange={(e) => {
            const next = e.target.checked;
            setIncluded(next);
            run(() => send(`/api/accounts/${account.id}`, "PATCH", { includeInForecast: next }), undefined, () => setIncluded(!next));
          }}
        />
        Include in forecasts
      </label>

      {correcting ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => send(`/api/accounts/${account.id}/correction`, "POST", { balance }),
              () => {
                setCorrecting(false);
                setBalance("");
              },
            );
          }}
        >
          <Label htmlFor={`balance-${account.id}`}>Balance in your bank now ({account.currency})</Label>
          <Input
            id={`balance-${account.id}`}
            inputMode="decimal"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            aria-describedby={error ? `error-${account.id}` : undefined}
            required
          />
          <div className="flex gap-2">
            <Button type="submit" loading={pending}>Save correction</Button>
            <Button type="button" variant="ghost" onClick={() => setCorrecting(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => setCorrecting(true)} className="self-start">
          Correct balance
        </Button>
      )}

      {error ? (
        <p id={`error-${account.id}`} role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
