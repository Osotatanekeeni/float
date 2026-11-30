"use client";

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/send-json";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** VAPID public keys travel as URL-safe base64; PushManager wants the raw bytes. */
function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

type Support = "unknown" | "unsupported" | "ios-not-installed" | "supported";

function readSupport(): Support {
  if (!("serviceWorker" in navigator) || !("Notification" in window)) return "unsupported";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "ios-not-installed";
  return "PushManager" in window ? "supported" : "unsupported";
}

/** Buffer alerts by Web Push on this device (FLT-FCT-06); with no device on, they come by email. */
export function NotificationSettings({ email }: { email: string }) {
  const support = useSyncExternalStore(() => () => {}, readSupport, () => "unknown" as Support);
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (support !== "supported") return;
    let live = true;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => live && setSubscribed(Boolean(sub)))
      .catch(() => live && setSubscribed(false));
    return () => {
      live = false;
    };
  }, [support]);

  const turnOn = () =>
    startTransition(async () => {
      setMessage(null);
      if (!PUBLIC_KEY) return setMessage({ ok: false, text: "Notifications aren't set up on this server yet." });
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setMessage({ ok: false, text: "Notifications are blocked for Float. You can allow them in your browser's site settings." });
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
        const result = await sendJson("/api/push/subscription", "POST", sub.toJSON());
        if (!result.ok) {
          await sub.unsubscribe();
          return setMessage({ ok: false, text: result.message });
        }
        setSubscribed(true);
        setMessage({ ok: true, text: "Notifications are on for this device." });
      } catch {
        setMessage({ ok: false, text: "This browser couldn't turn notifications on. Try again, or use another browser." });
      }
    });

  const turnOff = () =>
    startTransition(async () => {
      setMessage(null);
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await sendJson("/api/push/subscription", "DELETE", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setMessage({ ok: true, text: `Notifications are off for this device. Alerts will come by email to ${email} unless another device has them on.` });
    });

  const test = () =>
    startTransition(async () => {
      setMessage(null);
      const result = await sendJson("/api/push/test", "POST", {});
      setMessage(result.ok ? { ok: true, text: "Sent. It should appear in a moment." } : { ok: false, text: result.message });
    });

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">
        Float tells you once when you&apos;re projected to drop below your buffer. With notifications off on every device, it emails {email} instead.
      </p>
      {support === "unsupported" ? <p className="text-sm text-ink-2">This browser can&apos;t show notifications from websites.</p> : null}
      {support === "ios-not-installed" ? (
        <p className="text-sm text-ink-2">On iPhone and iPad, Apple only allows notifications for installed apps (iOS 16.4 or later). Add Float to your Home Screen, open it from there, then turn notifications on here.</p>
      ) : null}
      {support === "supported" ? (
        <div className="flex flex-wrap gap-2">
          {subscribed ? (
            <>
              <Button variant="outline" onClick={turnOff} loading={pending}>
                <BellOff aria-hidden />
                Turn off on this device
              </Button>
              <Button variant="ghost" onClick={test} disabled={pending}>
                Send a test notification
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={turnOn} loading={pending} disabled={subscribed === null}>
              <Bell aria-hidden />
              Turn on notifications
            </Button>
          )}
        </div>
      ) : null}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "rounded-input bg-status-available px-3 py-2 text-sm text-status-available-ink" : "rounded-input bg-status-caution px-3 py-2 text-sm text-status-caution-ink"}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
