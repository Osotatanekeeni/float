"use client";

import { scaleLinear } from "@visx/scale";
import { LinePath } from "@visx/shape";
import { FlaskConical, Trash2, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import type { ScenarioChange } from "@float/engine";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusPill } from "@/components/ui/status-pill";
import { formatDay } from "@/lib/format-date";
import { formatMoney, formatSignedMoney } from "@/lib/format-money";
import { sendJson } from "@/lib/send-json";
import type { Snapshot } from "@/lib/snapshot/types";
import { bringForward, comparisonView, type ComparisonView } from "@/lib/what-if/comparison";
import { describeChange } from "@/lib/what-if/describe-change";
import { useWhatIf } from "@/lib/what-if/store";
import { ChangeForm } from "./change-form";

export interface SavedScenarioRow {
  id: string;
  name: string;
  changes: ScenarioChange[];
}

const W = 360;
const H = 160;
const PAD = 8;

function ComparisonChart({ view }: { view: ComparisonView }) {
  const id = useId();
  const all = [...view.real, ...view.scenario, view.bufferMinor, 0];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const span = hi - lo || 1;
  const x = scaleLinear({ domain: [0, view.real.length - 1], range: [PAD, W - PAD] });
  const y = scaleLinear({ domain: [lo - span * 0.05, hi + span * 0.05], range: [H - PAD, PAD] });
  const money = (m: number) => formatMoney(m, view.currency);
  return (
    <figure className="flex flex-col gap-2">
      <figcaption id={id} className="sr-only">
        Real lowest point {money(view.lowest.real.balanceMinor)} on {formatDay(view.lowest.real.date)}; with this scenario {money(view.lowest.scenario.balanceMinor)} on{" "}
        {formatDay(view.lowest.scenario.date)}.
      </figcaption>
      <div className="flex flex-wrap gap-4 text-[0.6875rem] text-ink-2">
        <span className="flex items-center gap-1.5">
          <svg aria-hidden width="18" height="4">
            <line x1="0" y1="2" x2="18" y2="2" stroke="var(--brand-primary)" strokeWidth="2" />
          </svg>
          Real
        </span>
        <span className="flex items-center gap-1.5">
          <svg aria-hidden width="18" height="4">
            <line x1="0" y1="2" x2="18" y2="2" stroke="var(--accent-text)" strokeWidth="2" strokeDasharray="4 3" />
          </svg>
          With this scenario
        </span>
        <span className="flex items-center gap-1.5">
          <svg aria-hidden width="18" height="4">
            <line x1="0" y1="2" x2="18" y2="2" stroke="var(--status-shortfall-text)" strokeWidth="1" strokeDasharray="2 2" />
          </svg>
          Buffer
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-40 w-full md:h-52" role="img" aria-labelledby={id}>
        <line x1={PAD} x2={W - PAD} y1={y(view.bufferMinor)} y2={y(view.bufferMinor)} stroke="var(--status-shortfall-text)" strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
        <LinePath data={view.real} x={(_, i) => x(i)} y={(v) => y(v)} stroke="var(--brand-primary)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <LinePath data={view.scenario} x={(_, i) => x(i)} y={(v) => y(v)} stroke="var(--accent-text)" strokeWidth={2} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[0.6875rem] text-ink-2">
        <span>Today</span>
        <span>{formatDay(view.dates.at(-1)!)}</span>
      </div>
    </figure>
  );
}

/**
 * The what-if simulator (SIM-01, 02, 03, 05). Changes live in the browser and run through the same
 * engine as real data; nothing real changes until a scenario is applied (invariant 5).
 */
export function WhatIf({ snapshot, saved }: { snapshot: Snapshot; saved: SavedScenarioRow[] }) {
  const router = useRouter();
  const { savedId, name, changes, setName, add, remove, load, saved: markSaved, reset } = useWhatIf();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const view = useMemo(() => comparisonView(snapshot, changes, snapshot.settings.defaultMode), [snapshot, changes]);
  const money = (m: number) => formatMoney(m, view.currency);
  const signed = (m: number) => formatSignedMoney(m, view.currency);
  const pill = view.verdict.kind === "affordable" ? "available" : view.verdict.kind === "close-to-buffer" ? "caution" : "shortfall";
  const verdictLabel = view.verdict.kind === "affordable" ? "Affordable" : view.verdict.kind === "close-to-buffer" ? "Close to your buffer" : "Not affordable";

  const save = () =>
    startTransition(async () => {
      setMessage(null);
      const body = { name: name.trim(), changes };
      if (!body.name) return setMessage({ ok: false, text: "Give the scenario a name to save it." });
      if (savedId) {
        const r = await sendJson(`/api/scenarios/${savedId}`, "PATCH", body);
        setMessage(r.ok ? { ok: true, text: "Saved. Your real data hasn't changed." } : { ok: false, text: r.message });
      } else {
        try {
          const res = await fetch("/api/scenarios", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
          const data = (await res.json().catch(() => null)) as { id?: string; message?: string; fields?: Record<string, string> } | null;
          if (!res.ok || !data?.id) return setMessage({ ok: false, text: Object.values(data?.fields ?? {})[0] ?? data?.message ?? "We could not save it." });
          markSaved(data.id);
          setMessage({ ok: true, text: "Saved. Your real data hasn't changed." });
        } catch {
          return setMessage({ ok: false, text: "We could not reach the server. Try again." });
        }
      }
      router.refresh();
    });

  // SIM-04: exactly the listed, non-stale changes become real edits, after the user confirms the list.
  const applicable = changes.map((c, i) => ({ c, i })).filter(({ i }) => !view.stale.includes(i));
  const apply = () =>
    startTransition(async () => {
      setMessage(null);
      try {
        const res = await fetch("/api/scenarios/apply", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ changes: bringForward(applicable.map(({ c }) => c), String(snapshot.today)) }),
        });
        const data = (await res.json().catch(() => null)) as { applied?: number; skipped?: number[]; message?: string } | null;
        if (!res.ok) return setMessage({ ok: false, text: data?.message ?? "We could not apply it. Nothing was changed." });
        reset();
        setConfirming(false);
        setMessage({
          ok: true,
          text: `Applied ${data?.applied ?? 0} ${data?.applied === 1 ? "change" : "changes"} to your plan.${data?.skipped?.length ? ` ${data.skipped.length} no longer matched your data and were left out.` : ""}`,
        });
        router.refresh();
      } catch {
        setMessage({ ok: false, text: "We could not reach the server. Nothing was changed." });
      }
    });

  const removeSaved = (id: string) =>
    startTransition(async () => {
      const r = await sendJson(`/api/scenarios/${id}`, "DELETE", {});
      if (!r.ok) return setMessage({ ok: false, text: r.message });
      if (savedId === id) reset();
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      {saved.length ? (
        <section aria-labelledby="saved-title" className="flex flex-col gap-2">
          <h2 id="saved-title" className="text-section font-semibold text-ink">
            Saved scenarios
          </h2>
          <ul className="flex flex-col gap-2">
            {saved.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-input border border-line bg-surface px-3 py-1.5">
                <button type="button" className="min-h-11 flex-1 text-left text-sm font-medium text-brand" onClick={() => { load(s); setMessage(null); }}>
                  {s.name}
                  <span className="ml-2 font-normal text-ink-2">
                    {s.changes.length} {s.changes.length === 1 ? "change" : "changes"}
                  </span>
                </button>
                <Button variant="ghost" size="icon" aria-label={`Delete ${s.name}`} disabled={pending} onClick={() => removeSaved(s.id)}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Card className="border-dashed border-accent">
        <CardHeader>
          <div className="flex items-center gap-2">
            <FlaskConical aria-hidden className="size-5 text-accent-ink" />
            <CardTitle>{savedId ? name || "Scenario" : "New scenario"}</CardTitle>
          </div>
          <CardDescription>A what-if, not real data. Nothing changes in your accounts unless you apply it.</CardDescription>
        </CardHeader>
        {changes.length ? (
          <ul aria-label="Changes in this scenario" className="mb-4 flex flex-col gap-2">
            {changes.map((c, i) => (
              <li key={i} className="flex items-start justify-between gap-2 rounded-input bg-surface-2 px-3 py-2 text-sm text-ink">
                <span className="flex flex-col gap-1">
                  {describeChange(c, snapshot)}
                  {view.stale.includes(i) ? (
                    <span className="flex items-center gap-1 text-[0.8125rem] text-status-caution-ink">
                      <TriangleAlert aria-hidden className="size-3.5" />
                      Refers to something that no longer exists, so it is left out.
                    </span>
                  ) : null}
                </span>
                <Button variant="ghost" size="icon" aria-label={`Remove: ${describeChange(c, snapshot)}`} onClick={() => remove(i)}>
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-ink-2">Add a change to see how it moves your Safe-to-Spend.</p>
        )}
        <ChangeForm snapshot={snapshot} onAdd={add} />
      </Card>

      {changes.length ? (
        <>
          <section aria-labelledby="verdict-title" aria-live="polite" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <h2 id="verdict-title" className="sr-only">
              Verdict
            </h2>
            <StatusPill state={pill} className="self-start">
              {verdictLabel}
            </StatusPill>
            <p className="text-[0.9375rem] text-ink">{view.verdict.sentence}</p>
            <ul aria-label="What changes" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <li className="flex flex-col rounded-input bg-surface-2 px-3 py-2">
                <span className="text-xs text-ink-2">Safe to spend</span>
                <span className="money text-sm font-semibold text-ink">
                  {money(view.safeToSpend.realMinor)} → {money(view.safeToSpend.scenarioMinor)}
                </span>
                <span className="money text-xs text-ink-2">{signed(view.safeToSpend.deltaMinor)}</span>
              </li>
              <li className="flex flex-col rounded-input bg-surface-2 px-3 py-2">
                <span className="text-xs text-ink-2">Lowest point</span>
                <span className="money text-sm font-semibold text-ink">
                  {money(view.lowest.real.balanceMinor)} → {money(view.lowest.scenario.balanceMinor)}
                </span>
                <span className="text-xs text-ink-2">
                  {signed(view.lowest.deltaMinor)}, on {formatDay(view.lowest.scenario.date)}
                </span>
              </li>
              {view.milestones.map((m) => (
                <li key={m.days} className="flex flex-col rounded-input bg-surface-2 px-3 py-2">
                  <span className="text-xs text-ink-2">In {m.days} days</span>
                  <span className="money text-sm font-semibold text-ink">
                    {money(m.realMinor)} → {money(m.scenarioMinor)}
                  </span>
                  <span className="money text-xs text-ink-2">{signed(m.deltaMinor)}</span>
                </li>
              ))}
            </ul>
            <ComparisonChart view={view} />
            <p className="text-xs text-ink-2">An estimate based on your data, not financial advice.</p>
          </section>

          <section aria-labelledby="save-title" className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
            <h2 id="save-title" className="text-sm font-semibold text-ink">
              Keep this scenario
            </h2>
            <Label htmlFor="wi-scenario-name">Name</Label>
            <Input id="wi-scenario-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New laptop" />
            <div className="flex flex-wrap gap-2">
              <Button onClick={save} loading={pending}>
                {savedId ? "Save changes" : "Save scenario"}
              </Button>
              <Button variant="ghost" onClick={() => { reset(); setMessage(null); setConfirming(false); }}>
                Start again
              </Button>
            </div>
          </section>

          <section aria-labelledby="apply-title" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <h2 id="apply-title" className="text-sm font-semibold text-ink">
              Make it real
            </h2>
            {confirming ? (
              <>
                <p className="text-sm text-ink">These edits will be made to your plan, and nothing else:</p>
                <ul aria-label="Edits to apply" className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink">
                  {applicable.map(({ c, i }) => (
                    <li key={i}>{describeChange(c, snapshot)}</li>
                  ))}
                </ul>
                {applicable.length < changes.length ? (
                  <p className="text-[0.8125rem] text-status-caution-ink">{changes.length - applicable.length} out-of-date changes will be left out.</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={apply} loading={pending} disabled={applicable.length === 0}>
                    Apply {applicable.length} {applicable.length === 1 ? "change" : "changes"}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirming(false)}>
                    Not now
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-ink-2">Happy with it? Apply it to your real plan. You&apos;ll see the exact list of edits first.</p>
                <Button variant="outline" className="self-start" onClick={() => setConfirming(true)}>
                  Apply to my plan
                </Button>
              </>
            )}
          </section>
        </>
      ) : null}

      {message ? (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "rounded-input bg-status-available px-3 py-2 text-sm text-status-available-ink" : "rounded-input bg-status-caution px-3 py-2 text-sm text-status-caution-ink"}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
