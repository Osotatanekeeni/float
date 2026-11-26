"use client";

import type { ScenarioChange } from "@float/engine";
import { create } from "zustand";

/** The scenario being built. Lives only in the browser until it is saved (invariant 5). */
interface WhatIfState {
  savedId: string | null;
  name: string;
  changes: ScenarioChange[];
  setName: (name: string) => void;
  add: (change: ScenarioChange) => void;
  remove: (index: number) => void;
  load: (scenario: { id: string; name: string; changes: ScenarioChange[] }) => void;
  saved: (id: string) => void;
  reset: () => void;
}

export const useWhatIf = create<WhatIfState>((set) => ({
  savedId: null,
  name: "",
  changes: [],
  setName: (name) => set({ name }),
  add: (change) => set((s) => ({ changes: [...s.changes, change] })),
  remove: (index) => set((s) => ({ changes: s.changes.filter((_, i) => i !== index) })),
  load: (scenario) => set({ savedId: scenario.id, name: scenario.name, changes: scenario.changes }),
  saved: (id) => set({ savedId: id }),
  reset: () => set({ savedId: null, name: "", changes: [] }),
}));
