import type { Metadata } from "next";
import { ContentPage } from "@/components/content-page";
import { PaidEnrollment } from "@/components/paid-enrollment";
import { batchDate } from "@/lib/batch";
import { enrollmentAvailability, getDomains, getPolicies } from "@/lib/public-data";
import { cashfreeConfigured } from "@/lib/payments/cashfree";
import { hasGateway, sessionDb } from "@/lib/supabase/server";
import Link from "next/link";
import "./paid.css";

export const metadata: Metadata = { title: "Internship enrollment", alternates: { canonical: "/register" } };

export default async function Register({ searchParams }: { searchParams: Promise<{ domain?: string }> }) {
  const [{ domain }, domains, active, policies] = await Promise.all([searchParams, getDomains(), enrollmentAvailability(), getPolicies()]);
  const { data: auth } = (await (await sessionDb())?.auth.getUser()) ?? {};
  const googleEmail = auth?.user?.email_confirmed_at && auth.user.identities?.some(identity => identity.provider === "google") ? auth.user.email : undefined;
  const { batch, phase, mode } = active;
  const open = phase === "open" && mode === "internal";
  const message = open ? "Registration closes on " + batchDate(batch.closesAt, true) + "."
    : phase === "scheduled" ? "Registration opens on " + batchDate(batch.opensAt, true) + "."
      : "Check back for the next registration window.";
  return <ContentPage label="Internship enrollment" title="Apply for an internship" description={message}>
    {batch.id && <p><strong>{batch.id}</strong> · Starts {batchDate(batch.startsAt)} · One month · Virtual</p>}
    {!cashfreeConfigured && <p className="paid-message" role="status">Cashfree checkout · Not Configured</p>}
    {open && policies?.length !== 3 && <p className="paid-message">Enrollment will open once the current policies are published.</p>}
    {!googleEmail && <p><Link href="/login">Sign in with Google</Link> to connect your enrollment to your student account.</p>}
    <PaidEnrollment googleEmail={googleEmail} domains={domains} policies={policies?.map(({ id }) => id) ?? []} selected={domain} batch={batch.id}
      enabled={open && policies?.length === 3 && hasGateway && cashfreeConfigured} />
    <p><Link href="/register/payment">Check an existing payment</Link> · <Link href="/login">Existing user sign-in</Link></p>
  </ContentPage>;
}
