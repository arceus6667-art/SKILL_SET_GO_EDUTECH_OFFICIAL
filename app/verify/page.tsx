import type { Metadata } from "next";
import { ContentPage } from "@/components/content-page";
import { VerifyForm } from "@/components/public-forms";
import { verifyDocument } from "@/app/public-actions";
import { hasGateway } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Verify credentials", alternates: { canonical: "/verify" }, referrer: "no-referrer", robots: { index: false, follow: true } };

export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string; number?: string }> }) {
  const { token, number } = await searchParams;
  const value = typeof (token ?? number) === "string" ? (token ?? number ?? "").trim().slice(0, 96) : "";
  return <ContentPage title="Verify academy document" label="Credential verification" description="Enter the number printed on your Skill Set Go Edutech credential.">
    <VerifyForm seed={value} initialState={value ? await verifyDocument(value) : undefined} enabled={hasGateway} />
  </ContentPage>;
}
