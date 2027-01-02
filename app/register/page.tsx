import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ContentPage } from "@/components/content-page";
import { ApplyForm } from "@/components/public-forms";
import { Button } from "@/components/ui/button";
import { batchDate } from "@/lib/batch";
import { enrollmentAvailability, formatFee, getDomains, getPolicies } from "@/lib/public-data";
import { gateway, hasGateway } from "@/lib/supabase/server";
import { applicationReference } from "@/lib/cashfree";

export const metadata: Metadata = { title: "Internship enrollment", alternates: { canonical: "/register" } };

export default async function Register({ searchParams }: { searchParams: Promise<{ domain?: string | string[] }> }) {
  const { domain } = await searchParams;
  const existingApplication=await applicationReference();
  const [domains, active, policies] = await Promise.all([getDomains(), enrollmentAvailability(), getPolicies()]);
  const selected = domains.find((item) => item.slug === domain);
  const { batch, phase, mode, url } = active;
  const available = phase === "open" && selected?.enrollmentEnabled;
  const requirements = available && mode === "internal" && hasGateway ? await gateway("requirements") : null;
  const canApply = available && policies?.length === 3 && requirements?.status === "ok";
  const message = phase === "open" ? "Registration closes on " + batchDate(batch.closesAt, true) + "."
    : phase === "scheduled" ? "Registration opens on " + batchDate(batch.opensAt, true) + "."
      : batch.id ? "Registration for this batch is closed." : "Check back for the next registration window.";

  return <ContentPage label="Internship enrollment" title={selected?.title ?? "Get started"} description={message}>
    <Image className="registration-logo" src="/logo.webp" alt="Skill Set Go Edutech" width={110} height={110} />
    <p className="availability-message">Enrolling in the <strong>Power BI Applied Analytics</strong> course? <Link className="back-link" href="/courses">Sign in with Google on the Courses page</Link> instead of this internship form.</p>
    {existingApplication && <p className="availability-message">Already applied in this browser? <Link className="back-link" href="/payment/return">Resume checkout or check payment status</Link>.</p>}
    <form className="selection-form" action="/register" method="get">
      <label htmlFor="domain">Internship domain</label>
      <div><select defaultValue={selected?.slug ?? ""} id="domain" name="domain" required>
        <option value="" disabled>Select a domain</option>{domains.map((item) => <option key={item.slug} value={item.slug}>{item.title}</option>)}
      </select><Button type="submit" variant="outline">Check availability</Button></div>
    </form>
    {selected && <>
      <p>{selected.summary}</p>
      <p className="programme-meta">{[selected.duration, selected.delivery, formatFee(selected.fee, selected.currency)].filter(Boolean).join(" · ")}</p>
      {!!selected.benefits?.length && <div className="public-details"><h2>Programme benefits</h2><ul>{selected.benefits.map((benefit) => <li key={benefit}>{benefit}</li>)}</ul></div>}
      {available && mode === "external" && url && <Button asChild><a href={"/register/continue?domain=" + selected.slug}>Continue to registration <ArrowUpRight size={17} aria-hidden="true" /></a></Button>}
      {available && mode === "internal" && (canApply
        ? <ApplyForm domain={selected.slug} batch={batch.id} policies={policies.map(({ id, kind, version }) => ({ id, kind, version }))} linkedinRequired={requirements.linkedin_required === true} />
        : <p className="availability-message">The registration form is temporarily unavailable.</p>)}
      {!selected.enrollmentEnabled && <p className="availability-message">Enrollment for this programme is closed.</p>}
    </>}
    <p>Student portal access is provided after successful enrollment and account approval.</p>
<div className="policy-links"><Link href="/terms-and-conditions">Terms and conditions</Link><Link href="/privacy-policy">Privacy policy</Link><Link href="/refund-policy">Refund policy</Link><Link href="/faq">FAQs</Link><Link href="/login">Existing user sign-in</Link></div>
  </ContentPage>;
}
