"use client";

import { useActionState, useState } from "react";
import Script from "next/script";
import Link from "next/link";
import { beginCheckout, retryCheckout, type CheckoutState } from "@/app/register/payment-actions";
import { Button } from "@/components/ui/button";

type CashfreeSDK = (config: { mode: "sandbox" | "production" }) => {
  checkout(config: { paymentSessionId: string; redirectTarget: "_self" }): Promise<{ error?: { message?: string } } | undefined>;
};

function Checkout({ state }: { state: CheckoutState }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!state.session) return state.message ? <p role="alert">{state.message}</p> : null;
  const session = state.session;
  const mode = state.mode!;
  async function open() {
    const sdk = (window as Window & { Cashfree?: CashfreeSDK }).Cashfree;
    if (!sdk) return;
    setBusy(true);
    try {
      const result = await sdk({ mode }).checkout({ paymentSessionId: session, redirectTarget: "_self" });
      if (result?.error) setMessage("Checkout could not open. Try again.");
    } catch { setMessage("Checkout could not open. Try again."); }
    finally { setBusy(false); }
  }
  return <div className="grid gap-3">
    <Script src="https://sdk.cashfree.com/js/v3/cashfree.js" onReady={() => setReady(true)} onError={() => setMessage("Cashfree could not load.")} />
    <Button type="button" onClick={open} disabled={!ready || busy}>{busy ? "Opening Cashfree…" : "Open Cashfree checkout"}</Button>
    {message && <p role="alert">{message}</p>}
  </div>;
}

export function RetryPayment() {
  const [state, action, pending] = useActionState(retryCheckout, {});
  return <><form action={action}><Button disabled={pending}>{pending ? "Checking…" : "Retry payment"}</Button></form><Checkout state={state} /></>;
}

export function PaidEnrollment({ domains, policies, selected, batch, enabled, googleEmail }: {
  domains: { slug: string; title: string; enrollmentEnabled: boolean }[];
  policies: string[]; selected?: string; batch: string; enabled: boolean; googleEmail?: string;
}) {
  const [state, action, pending] = useActionState(beginCheckout, {});
  const [accepted, setAccepted] = useState(false);
  const [valid, setValid] = useState(false);
  const [phoneStep, setPhoneStep] = useState(false);
  return <form action={action} className="paid-form" onChange={(event) => setValid(event.currentTarget.checkValidity())}
    onSubmit={(event) => { if (!phoneStep) { event.preventDefault(); setPhoneStep(true); } }}>
    <input type="hidden" name="batch" value={batch} />
    {policies.map((id) => <input key={id} type="hidden" name="policy" value={id} />)}
    <div className="grid gap-4">
      <label>Full Name <span>As required on official documents</span><input required name="name" autoComplete="name" minLength={2} maxLength={140} /></label>
      <label>Email Address<input required name="email" type="email" autoComplete="email" defaultValue={googleEmail} readOnly={Boolean(googleEmail)} maxLength={254} /></label>
      <label>LinkedIn Profile URL<input required type="url" name="linkedin" placeholder="https://www.linkedin.com/in/your-profile" maxLength={300} /></label>
      <label>Internship Domain<select required name="domain" defaultValue={selected ?? ""}><option value="" disabled>Select a domain</option>
        {domains.map((domain) => <option key={domain.slug} value={domain.slug} disabled={!domain.enrollmentEnabled}>{domain.title}</option>)}
      </select></label>
      <label>Why do you want to join this internship?<textarea name="motivation" required rows={4} minLength={10} maxLength={3000} /></label>
    </div>
    <section className="paid-plan" aria-labelledby="paid-plan-title">
      <p className="eyebrow" id="paid-plan-title">Digital Skills Internship Program</p>
      <h2>₹500 <small>Enrollment Fee</small></h2>
      <ul>{["One-month virtual internship","Official Internship Offer Letter","Dedicated Student Portal Access","Weekly Projects and Learning Resources","Certificate of Experience","Letter of Recommendation"].map((item) => <li key={item}>{item}</li>)}</ul>
      <p>Completion documents are subject to successful internship completion and applicable approval.</p>
    </section>
    <div className="flex gap-3 items-start">
      <input type="checkbox" id="paid-accept" name="accepted" value="yes" required checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
      <label htmlFor="paid-accept">I have read and agree to the <Link href="/terms-and-conditions" target="_blank">Terms &amp; Conditions</Link>, <Link href="/privacy-policy" target="_blank">Privacy Policy</Link> and <Link href="/refund-policy" target="_blank">Refund Policy</Link>.</label>
    </div>
    {phoneStep && <label>Cashfree checkout mobile number <span>Cashfree requires an Indian mobile number to create the payment order.</span>
      <input name="phone" type="tel" autoComplete="tel-national" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} required />
    </label>}
    {!state.session && <Button type="submit" className="w-full" disabled={!enabled || !valid || !accepted || pending}>
      {pending ? "Preparing checkout…" : phoneStep ? "Continue to Cashfree" : "Proceed to Pay"}
    </Button>}
    <Checkout state={state} />
  </form>;
}
