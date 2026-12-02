import type { Metadata } from "next";
import { AuthTransit } from "@/components/auth/transit";

export const metadata: Metadata = { title: "Verify your account", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function Callback({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <AuthTransit code={params.code} token={params.token_hash} type={params.type} error={params.error} />;
}
