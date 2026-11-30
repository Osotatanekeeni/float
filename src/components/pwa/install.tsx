"use client";

import { Download, Share, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED = "float.install-dismissed";

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

const noSubscribe = () => () => {};

/** Browser-only facts read without an effect, so the server render and the first client render agree. */
function usePlatform(): "unknown" | "installed" | "ios" | "other" {
  return useSyncExternalStore(
    noSubscribe,
    () => (isStandalone() ? "installed" : isIos() ? "ios" : "other"),
    () => "unknown",
  );
}

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readDismissed() {
  try {
    return localStorage.getItem(DISMISSED) === "1";
  } catch {
    return false;
  }
}

/** The browser's install offer (Chromium only), kept for when we want to show it. */
function useInstall() {
  const platform = usePlatform();
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const state = installed || platform === "installed" ? "installed" : event ? "promptable" : platform === "ios" ? "ios" : platform === "unknown" ? "unknown" : "unavailable";
  const install = async () => {
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setEvent(null);
  };
  return { state, install };
}

function IosGuide() {
  return (
    <p className="flex flex-wrap items-center gap-1 text-sm text-ink-2">
      In Safari, tap <Share aria-label="Share" className="size-4 text-brand" /> Share, then &ldquo;Add to Home Screen&rdquo;. Float then opens like an app and
      works offline.
    </p>
  );
}

/** Shown once on home after setup (FLT-PWA-06). Dismissing it keeps it away; Settings still offers it. */
export function InstallCard() {
  const { state, install } = useInstall();
  const storedDismissal = useSyncExternalStore(subscribeStorage, readDismissed, () => true);
  const [dismissedNow, setDismissedNow] = useState(false);
  if (storedDismissal || dismissedNow || (state !== "promptable" && state !== "ios")) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      // Private mode: it just shows again next time.
    }
    setDismissedNow(true);
  };
  return (
    <section aria-labelledby="install-title" className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 id="install-title" className="text-sm font-semibold text-ink">
          Keep Float on your home screen
        </h2>
        <Button variant="ghost" size="icon" aria-label="Not now" onClick={dismiss}>
          <X aria-hidden />
        </Button>
      </div>
      {state === "ios" ? (
        <IosGuide />
      ) : (
        <>
          <p className="text-sm text-ink-2">Open it in one tap for your daily check, even offline.</p>
          <Button
            variant="secondary"
            className="self-start"
            onClick={async () => {
              await install();
              dismiss();
            }}
          >
            <Download aria-hidden />
            Install Float
          </Button>
        </>
      )}
    </section>
  );
}

/** Always available from Settings (FLT-PWA-06). */
export function InstallSettings() {
  const { state, install } = useInstall();
  if (state === "installed") return <p className="text-sm text-ink-2">Float is installed on this device.</p>;
  if (state === "ios") return <IosGuide />;
  if (state === "promptable")
    return (
      <Button variant="outline" className="self-start" onClick={install}>
        <Download aria-hidden />
        Install Float
      </Button>
    );
  return <p className="text-sm text-ink-2">Use your browser&apos;s menu to install Float or add it to your home screen.</p>;
}
