import type { Metadata } from "next";
import { EditRulePage } from "@/components/rules/edit-rule-page";

export const metadata: Metadata = { title: "Edit expense" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EditRulePage ruleType="expense" params={params} />;
}
