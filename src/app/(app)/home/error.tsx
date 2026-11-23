"use client";

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function HomeError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Card role="alert" className="mx-auto w-full max-w-xl">
      <CardHeader>
        <CardTitle>We could not work out your Safe-to-Spend</CardTitle>
        <CardDescription>Your data is safe. Check your connection and try again.</CardDescription>
      </CardHeader>
      <Button onClick={reset}>Try again</Button>
    </Card>
  );
}
