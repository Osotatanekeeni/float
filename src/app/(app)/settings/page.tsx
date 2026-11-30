import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { addDays, calendarDate, money, toMajorString } from "@float/engine";
import { signOutAction, signOutEverywhereAction } from "@/app/sign-in/actions";
import { RatesSection } from "@/components/settings/rates-section";
import { SettingsForm } from "@/components/settings/settings-form";
import { YourData } from "@/components/settings/your-data";
import { InstallSettings } from "@/components/pwa/install";
import { NotificationSettings } from "@/components/settings/notifications";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { STALE_RATE_DAYS } from "@/lib/snapshot/to-forecast-input";
import { requireUserId, UnauthenticatedError } from "@/server/auth/guard";
import { loadSettingsPage } from "@/server/settings-page";

export const metadata: Metadata = { title: "Settings" };

async function Settings() {
  await connection();
  let userId: string;
  try {
    userId = await requireUserId();
  } catch (error) {
    if (error instanceof UnauthenticatedError) redirect("/sign-in");
    throw error;
  }
  const { snapshot, rates, profile } = await loadSettingsPage(userId);
  if (!snapshot) redirect("/sign-in");
  const base = snapshot.settings.baseCurrency;
  const today = String(snapshot.today);
  const currencies = [...new Set(snapshot.accounts.map((a) => a.currency).filter((c) => c !== base))].sort();
  const buffer = toMajorString(money(snapshot.settings.bufferMinor, base)).replace(/\.0+$/, "");

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Safe-to-Spend</CardTitle>
          <CardDescription>Your base currency is {base}.</CardDescription>
        </CardHeader>
        <SettingsForm initial={{ buffer, currency: base, defaultMode: snapshot.settings.defaultMode, timezone: snapshot.settings.timezone }} />
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
        </CardHeader>
        <NotificationSettings email={profile?.email ?? "your email"} />
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Exchange rates</CardTitle>
          <CardDescription>Float never fetches rates: you enter them, with the date, and every converted figure shows which rate it used.</CardDescription>
        </CardHeader>
        <RatesSection
          base={base}
          currencies={currencies}
          today={today}
          staleBefore={addDays(calendarDate(today), -STALE_RATE_DAYS)}
          rates={rates.map((r) => ({ id: r.id, from: r.from.trim(), to: r.to.trim(), rate: r.rate, effectiveDate: r.effectiveDate, sourceNote: r.sourceNote }))}
        />
      </Card>
    </>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink md:text-[1.75rem]">Settings</h1>
      <Suspense fallback={<div role="status" aria-label="Loading settings" className="h-96 animate-pulse rounded-card bg-surface-2" />}>
        <Settings />
      </Suspense>
      <Card>
        <CardHeader>
          <CardTitle>Install the app</CardTitle>
        </CardHeader>
        <InstallSettings />
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Your data</CardTitle>
        </CardHeader>
        <YourData />
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
        </CardHeader>
        <div className="flex flex-wrap gap-2">
          <form action={signOutAction}>
            <Button type="submit" variant="outline">
              Sign out
            </Button>
          </form>
          <form action={signOutEverywhereAction}>
            <Button type="submit" variant="ghost">
              Sign out on all devices
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
