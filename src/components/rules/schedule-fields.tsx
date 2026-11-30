"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ScheduleJson } from "@/lib/snapshot/types";

export type ScheduleKind = ScheduleJson["kind"];

/** The builder's working state; turned into a Schedule on submit and checked with the shared schema. */
export interface ScheduleDraft {
  kind: ScheduleKind;
  date: string;
  start: string;
  end: string;
  day: string;
  dates: string[];
}

export const selectClass =
  "min-h-11 w-full rounded-input border border-line-strong bg-surface px-3 text-base text-ink md:text-sm aria-[invalid=true]:border-status-shortfall-ink";

const KINDS: { value: ScheduleKind; label: string }[] = [
  { value: "once", label: "One time" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "biweekly", label: "Every two weeks" },
  { value: "monthly", label: "Every month" },
  { value: "custom", label: "On set dates" },
];

export function draftFor(today: string): ScheduleDraft {
  return { kind: "once", date: today, start: today, end: "", day: String(Number(today.slice(8, 10))), dates: [""] };
}

/** The builder's state for an existing schedule, when editing a rule. */
export function draftFromSchedule(s: ScheduleJson, today: string): ScheduleDraft {
  const base = draftFor(today);
  switch (s.kind) {
    case "once":
      return { ...base, kind: "once", date: s.date };
    case "custom":
      return { ...base, kind: "custom", dates: [...s.dates] };
    case "monthly":
      return { ...base, kind: "monthly", start: s.start, end: s.end ?? "", day: String(s.day) };
    default:
      return { ...base, kind: s.kind, start: s.start, end: s.end ?? "" };
  }
}

export function toScheduleJson(d: ScheduleDraft): ScheduleJson {
  const end = d.end ? { end: d.end } : {};
  switch (d.kind) {
    case "once":
      return { kind: "once", date: d.date };
    case "custom":
      return { kind: "custom", dates: d.dates.filter(Boolean) };
    case "monthly":
      return { kind: "monthly", start: d.start, day: d.day === "last-working-day" ? "last-working-day" : Number(d.day), ...end };
    default:
      return { kind: d.kind, start: d.start, ...end };
  }
}

export function ScheduleFields({ draft, onChange, error }: { draft: ScheduleDraft; onChange: (next: ScheduleDraft) => void; error?: string }) {
  const set = (patch: Partial<ScheduleDraft>) => onChange({ ...draft, ...patch });
  const repeating = draft.kind !== "once" && draft.kind !== "custom";

  return (
    <fieldset className="flex flex-col gap-3 rounded-card border border-line p-4" aria-describedby={error ? "schedule-error" : undefined}>
      <legend className="px-1 text-sm font-semibold text-ink">When</legend>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="schedule-kind">How often</Label>
        <select id="schedule-kind" className={selectClass} value={draft.kind} onChange={(e) => set({ kind: e.target.value as ScheduleKind })}>
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
      </div>

      {draft.kind === "once" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="schedule-date">Date</Label>
          <Input id="schedule-date" type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
      ) : null}

      {repeating ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-start">Starts</Label>
            <Input id="schedule-start" type="date" value={draft.start} onChange={(e) => set({ start: e.target.value })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-end">Ends (optional)</Label>
            <Input id="schedule-end" type="date" value={draft.end} onChange={(e) => set({ end: e.target.value })} />
          </div>
        </div>
      ) : null}

      {draft.kind === "monthly" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="schedule-day">Day of the month</Label>
          <select id="schedule-day" className={selectClass} value={draft.day} onChange={(e) => set({ day: e.target.value })}>
            {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((day) => (
              <option key={day} value={day}>
                {day}
                {Number(day) > 28 ? " (or the last day of shorter months)" : ""}
              </option>
            ))}
            <option value="last-working-day">Last working day</option>
          </select>
        </div>
      ) : null}

      {draft.kind === "custom" ? (
        <div className="flex flex-col gap-2">
          {draft.dates.map((date, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor={`schedule-dates-${i}`}>Date {i + 1}</Label>
                <Input
                  id={`schedule-dates-${i}`}
                  type="date"
                  value={date}
                  onChange={(e) => set({ dates: draft.dates.map((d, j) => (j === i ? e.target.value : d)) })}
                />
              </div>
              {draft.dates.length > 1 ? (
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove date ${i + 1}`} onClick={() => set({ dates: draft.dates.filter((_, j) => j !== i) })}>
                  <X aria-hidden />
                </Button>
              ) : null}
            </div>
          ))}
          <Button type="button" variant="outline" className="self-start" onClick={() => set({ dates: [...draft.dates, ""] })}>
            <Plus aria-hidden />
            Add another date
          </Button>
        </div>
      ) : null}

      {error ? (
        <p id="schedule-error" className="text-[0.8125rem] text-status-shortfall-ink">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
