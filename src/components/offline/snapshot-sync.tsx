"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { clearQueue, clearSnapshot, flushQueue, saveSnapshot } from "@/lib/offline/snapshot-store";
import type { Snapshot } from "@/lib/snapshot/types";

/** Keeps the offline copy fresh: on each app load and whenever the connection comes back (FLT-PWA-03). */
export function SnapshotSync() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      if (!navigator.onLine) return;
      try {
        // Queued quick-adds go first (FLT-PWA-04), so the fresh snapshot includes them.
        if ((await flushQueue()) > 0 && !cancelled) router.refresh();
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
  }, [router]);
  return null;
}

/** Deletes the offline copy; mounted on the sign-in page, where sign-out lands. */
export function SnapshotClear() {
  useEffect(() => {
    void clearSnapshot().catch(() => undefined);
    void clearQueue().catch(() => undefined);
  }, []);
  return null;
}
