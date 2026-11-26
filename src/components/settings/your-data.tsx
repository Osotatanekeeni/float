"use client";

import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendJson } from "@/lib/send-json";

/** Export everything, or delete the account and all its data (PRD: data export and deletion). */
export function YourData() {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-ink-2">A copy of everything Float holds about you: accounts, transactions, rules, commitments, rates and scenarios, as a JSON file.</p>
        <Button asChild variant="outline" className="self-start">
          <a href="/api/export" download>
            <Download aria-hidden />
            Download my data
          </a>
        </Button>
      </div>
      <div className="flex flex-col gap-2 border-t border-line pt-4">
        {deleting ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                setError(null);
                const result = await sendJson("/api/account", "DELETE", { confirm: typed.trim() });
                if (!result.ok) return setError(result.message);
                router.replace("/sign-in");
                router.refresh();
              });
            }}
          >
            <p className="text-sm text-ink">
              This deletes your account and all its data for good, and signs you out on every device. Download your data first if you want a copy.
            </p>
            <Label htmlFor="confirm-delete">Type DELETE to confirm</Label>
            <Input id="confirm-delete" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="secondary" loading={pending} disabled={typed.trim() !== "DELETE"} className="text-status-shortfall-ink">
                Delete my account
              </Button>
              <Button type="button" variant="ghost" onClick={() => setDeleting(false)}>
                Cancel
              </Button>
            </div>
            {error ? (
              <p role="alert" className="rounded-input bg-status-caution px-3 py-2 text-[0.8125rem] text-status-caution-ink">
                {error}
              </p>
            ) : null}
          </form>
        ) : (
          <Button variant="ghost" className="self-start text-status-shortfall-ink" onClick={() => setDeleting(true)}>
            Delete my account
          </Button>
        )}
      </div>
    </div>
  );
}
