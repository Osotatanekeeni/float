"use client";

import { useEffect } from "react";
import { clearSnapshot, saveSnapshot } from "@/lib/offline/snapshot-store";
import type { Snapshot } from "@/lib/snapshot/types";

/** Keeps the offline copy fresh: on each app load and whenever the connection comes back (FLT-PWA-03). */
export function SnapshotSync() {
  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await fetch("/api/snapshot", { cache: "no-store" });
        if (res.status === 401) return await clearSnapshot();
        if (!res.ok || cancelled) return;
        await saveSnapshot((await res.json()) as Snapshot);
      } catch {
        // Offline or the server is unreachable: keep the copy we have.
      }
    };
    void sync();
    window.addEventListener("online", sync);
    return () => {
      cancelled = true;
      window.removeEventListener("online", sync);
    };
  }, []);
  return null;
}

/** Deletes the offline copy; mounted on the sign-in page, where sign-out lands. */
export function SnapshotClear() {
  useEffect(() => {
    void clearSnapshot().catch(() => undefined);
  }, []);
  return null;
}
