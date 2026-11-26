"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/send-json";

/** Edit, pause or resume (expenses, FLT-EXP-03) and delete one rule. Deleting asks inline first. */
export function RuleActions({ ruleType, id, name, paused }: { ruleType: "income" | "expense"; id: string; name: string; paused?: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const base = ruleType === "income" ? "/income" : "/expenses";
  const api = ruleType === "income" ? "/api/income" : "/api/expenses";

  const run = (method: string, body: unknown) =>
    startTransition(async () => {
      setError(null);
      const result = await sendJson(`${api}/${id}`, method, body);
      if (!result.ok) return setError(result.message);
      setConfirming(false);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href={`${base}/${id}/edit`} aria-label={`Edit ${name}`}>
            Edit
          </Link>
        </Button>
        {ruleType === "expense" ? (
          <Button variant="outline" loading={pending && !confirming} onClick={() => run("PATCH", { paused: !paused })}>
            {paused ? "Resume" : "Pause"}
          </Button>
        ) : null}
        <Button variant="ghost" aria-expanded={confirming} onClick={() => setConfirming(!confirming)}>
          Delete
        </Button>
      </div>
      {confirming ? (
        <div className="flex flex-col gap-2 rounded-input bg-surface-2 p-3">
          <p className="text-sm text-ink">
            {name} leaves your forecast. Money already received or paid stays in your account history.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" loading={pending} onClick={() => run("DELETE", {})}>
              Delete {name}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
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
