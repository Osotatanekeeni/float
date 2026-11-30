"use client";

import { TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { BufferCrossing } from "@/lib/alerts/buffer-crossings";
import { formatDay } from "@/lib/format-date";
import { formatMoney } from "@/lib/format-money";
import { sendJson } from "@/lib/send-json";

/** "Buffer breach: amber card with date and amount" (PRD 3, states); dismissible, once per crossing date. */
export function BufferAlerts({ alerts }: { alerts: { id: string; data: BufferCrossing }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (alerts.length === 0) return null;
  return (
    <ul aria-label="Alerts" className="flex flex-col gap-2">
      {alerts.map(({ id, data }) => (
        <li key={id} className="flex items-start gap-3 rounded-card bg-status-caution px-4 py-3 text-sm text-status-caution-ink">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">
            You&apos;re projected to drop below your {formatMoney(data.bufferMinor, data.currency)} buffer on {formatDay(data.date)}, reaching{" "}
            {formatMoney(data.lowestMinor, data.currency)} on {formatDay(data.lowestDate)}.{" "}
            <Link href="/timeline" className="font-medium underline underline-offset-4">
              See the timeline
            </Link>
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Dismiss this alert"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await sendJson(`/api/alerts/${id}`, "PATCH", {});
                if (r.ok) router.refresh();
              })
            }
          >
            <X aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}
