"use client";

import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { QuickAdd } from "@/components/add/quick-add";
import { Breakdown } from "@/components/breakdown/breakdown";
import { SafeToSpendPanel } from "@/components/home/safe-to-spend-panel";
import { Timeline } from "@/components/timeline/timeline";
import { breakdownView } from "@/lib/breakdown/breakdown-view";
import { homeSummary } from "@/lib/home/home-summary";
import { readSnapshot } from "@/lib/offline/snapshot-store";
import type { Snapshot } from "@/lib/snapshot/types";
import { cn } from "@/lib/utils";

type Tab = "home" | "timeline" | "breakdown" | "add";

function asOfText(iso: string) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }).format(new Date(iso));
}

/**
 * Home, timeline and breakdown from the last synced snapshot (FLT-PWA-03), read-only, with its "as of"
 * time. The engine runs here, so every figure is still computed, not stored. Shows `fallback` when there
 * is no copy (never synced, or signed out).
 */
export function OfflineView({ fallback }: { fallback: React.ReactNode }) {
  const [state, setState] = useState<{ loading: boolean; snapshot?: Snapshot }>({ loading: true });
  const [tab, setTab] = useState<Tab>("home");

  useEffect(() => {
    readSnapshot()
      .then((snapshot) => setState({ loading: false, snapshot }))
      .catch(() => setState({ loading: false }));
  }, []);

  if (state.loading) return <div role="status" aria-label="Loading your last saved figures" className="h-64 animate-pulse rounded-card bg-surface-2" />;
  const snapshot = state.snapshot;
  if (!snapshot) return <>{fallback}</>;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Your figures, offline</h1>
      <p role="status" className="flex items-start gap-2 rounded-input bg-status-info px-3 py-2 text-sm text-status-info-ink">
        <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0" />
        You&apos;re offline. These figures are as of {asOfText(snapshot.asOf)} and can&apos;t be changed until you reconnect; anything you add waits on this device until then.
      </p>
      <div role="group" aria-label="Show" className="grid grid-cols-4 gap-1 rounded-card bg-surface-2 p-1">
        {(["home", "timeline", "breakdown", "add"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={cn("min-h-11 rounded-input text-sm font-semibold", tab === t ? "bg-surface text-ink shadow-card" : "text-ink-2")}
          >
            {t === "home" ? "Home" : t === "timeline" ? "Timeline" : t === "breakdown" ? "Breakdown" : "Add"}
          </button>
        ))}
      </div>
      {tab === "home" ? <SafeToSpendPanel summary={homeSummary(snapshot)} /> : null}
      {tab === "timeline" ? <Timeline snapshot={snapshot} readOnly /> : null}
      {tab === "breakdown" ? <Breakdown view={breakdownView(snapshot)} /> : null}
      {tab === "add" ? <QuickAdd offline accounts={snapshot.accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))} today={String(snapshot.today)} /> : null}
    </div>
  );
}
