"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { selectClass } from "@/components/rules/schedule-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendJson } from "@/lib/send-json";
import { cn } from "@/lib/utils";

const MODES = [
  { value: "cautious", label: "Cautious", hint: "Confirmed income only" },
  { value: "expected", label: "Expected", hint: "Adds estimated income" },
  { value: "optimistic", label: "Optimistic", hint: "Adds uncertain income" },
] as const;

/** Buffer, default chart mode and timezone (FLT-FCT-06). Safe-to-Spend is always Cautious, whatever the mode (D1). */
export function SettingsForm({ initial }: { initial: { buffer: string; currency: string; defaultMode: "cautious" | "expected" | "optimistic"; timezone: string } }) {
  const router = useRouter();
  const [buffer, setBuffer] = useState(initial.buffer);
  const [mode, setMode] = useState(initial.defaultMode);
  const [timezone, setTimezone] = useState(initial.timezone);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setMessage(null);
          const result = await sendJson("/api/me", "PATCH", { buffer, defaultMode: mode, timezone });
          setMessage(result.ok ? { ok: true, text: "Saved. Safe-to-Spend now uses these settings." } : { ok: false, text: result.message });
          if (result.ok) router.refresh();
        });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="buffer">Buffer ({initial.currency})</Label>
        <Input id="buffer" inputMode="decimal" value={buffer} onChange={(e) => setBuffer(e.target.value)} aria-describedby="buffer-hint" />
        <p id="buffer-hint" className="text-[0.8125rem] text-ink-2">
          The least you want to keep at any point. Safe-to-Spend keeps your lowest projected day above this.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">Timeline starts in</legend>
        {MODES.map((m) => (
          <label key={m.value} className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-input border px-3 py-2.5", mode === m.value ? "border-brand bg-brand-subtle" : "border-line")}>
            <input type="radio" name="defaultMode" value={m.value} checked={mode === m.value} onChange={() => setMode(m.value)} className="mt-1 size-4 accent-[var(--brand-primary)]" />
            <span className="flex flex-col">
              <span className="text-sm font-medium text-ink">{m.label}</span>
              <span className="text-[0.8125rem] text-ink-2">{m.hint}</span>
            </span>
          </label>
        ))}
        <p className="text-[0.8125rem] text-ink-2">Safe-to-Spend always counts confirmed income only, whichever mode the timeline shows.</p>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="timezone">Time zone</Label>
        <select id="timezone" className={selectClass} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replaceAll("_", " ")}
            </option>
          ))}
        </select>
        <p className="text-[0.8125rem] text-ink-2">Dates and &quot;today&quot; follow this time zone, even when you travel.</p>
      </div>

      {message ? (
        <p role={message.ok ? "status" : "alert"} className={cn("rounded-input px-3 py-2 text-[0.8125rem]", message.ok ? "bg-status-available text-status-available-ink" : "bg-status-caution text-status-caution-ink")}>
          {message.text}
        </p>
      ) : null}
      <Button type="submit" loading={pending} className="self-start">
        Save settings
      </Button>
    </form>
  );
}
