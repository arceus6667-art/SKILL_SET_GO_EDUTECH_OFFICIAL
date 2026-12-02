import type { Metadata } from "next";
import { PortalAccess } from "@/components/portal-access";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: true } };

export default async function Login({ searchParams }: { searchParams: Promise<{ updated?: string }> }) {
  return <PortalAccess updated={(await searchParams).updated === "1"} />;
}
