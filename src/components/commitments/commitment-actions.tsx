"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendJson } from "@/lib/send-json";
import { selectClass } from "@/components/rules/schedule-fields";

type Mode = "top-up" | "reduce" | "release" | null;

/** Top up, reduce or release one commitment (FLT-COM-03). Each change is recorded with its date. */
export function CommitmentActions({ id, name, accounts }: { id: string; name: string; accounts: { id: string; name: string; currency: string }[] }) {
  const router = useRouter();
  const uid = useId();
  const [mode, setMode] = useState<Mode>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? "";

  const run = (url: string, body: unknown) =>
    startTransition(async () => {
      setError(null);
      const result = await sendJson(url, "POST", body);
      if (!result.ok) return setError(result.message);
      setMode(null);
      setAmount("");
      router.refresh();
    });

  const open = (next: Mode) => {
    setError(null);
    setMode(mode === next ? null : next);
  };

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" aria-expanded={mode === "top-up"} onClick={() => open("top-up")}>
          Top up
        </Button>
        <Button variant="outline" aria-expanded={mode === "reduce"} onClick={() => open("reduce")}>
          Reduce
        </Button>
        <Button variant="ghost" aria-expanded={mode === "release"} onClick={() => open("release")}>
          Release
        </Button>
      </div>

      {mode === "top-up" || mode === "reduce" ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(`/api/commitments/${id}/reservations`, { accountId, amount, direction: mode });
          }}
        >
          <Label htmlFor={`${uid}-account`}>{mode === "top-up" ? "From account" : "In account"}</Label>
          <select id={`${uid}-account`} className={selectClass} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <Label htmlFor={`${uid}-amount`}>Amount ({currency})</Label>
          <Input id={`${uid}-amount`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          <Button type="submit" variant="secondary" loading={pending} className="self-start">
            {mode === "top-up" ? "Save top-up" : "Save reduction"}
          </Button>
        </form>
      ) : null}

      {mode === "release" ? (
        <div className="flex flex-col gap-2 rounded-input bg-surface-2 p-3">
          <p className="text-sm text-ink">The reserved money becomes available again. The history of this commitment is kept.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={pending} onClick={() => run(`/api/commitments/${id}/release`, {})}>
              Release {name}
            </Button>
            <Button variant="ghost" onClick={() => setMode(null)}>
              Keep it
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
