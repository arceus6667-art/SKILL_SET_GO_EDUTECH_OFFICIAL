"use client";

import { useActionState } from "react";
import { searchDocument, submitContact, type PublicState } from "@/app/public-actions";
import { Button } from "@/components/ui/button";

const initial: PublicState = { message: "" };

function Feedback({ state }: { state: PublicState }) {
  return state.message ? <p className="auth-feedback" role={state.ok ? "status" : "alert"}>{state.message}</p> : null;
}

function Honeypot() {
  return <div hidden><label htmlFor="website">Leave this field empty</label><input id="website" name="website" autoComplete="off" tabIndex={-1} /></div>;
}

export function ContactForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(submitContact, initial);
  return <form action={action} className="gateway-form full-width">
    <Honeypot />
    <label htmlFor="support-email">Email address</label><input id="support-email" name="email" type="email" autoComplete="email" required maxLength={254} />
    <label htmlFor="support-subject">Subject</label><input id="support-subject" name="subject" required minLength={4} maxLength={140} />
    <label htmlFor="support-category">Category</label><select id="support-category" name="category" required defaultValue=""><option value="" disabled>Select a category</option><option value="enrollment">Enrollment</option><option value="login">Sign-in</option><option value="assignments">Assignments</option><option value="credentials">Credentials and verification</option><option value="other">Other</option></select>
    <label htmlFor="support-message">Message</label><textarea id="support-message" name="message" required minLength={12} maxLength={2500} />
    {!enabled && <p className="auth-feedback" role="status">The contact form is temporarily unavailable.</p>}
    <Button type="submit" disabled={pending || !enabled}>{pending ? "Sending…" : "Send message"}</Button><Feedback state={state} />
  </form>;
}

export function VerifyForm({ seed = "", initialState = initial, enabled }: { seed?: string; initialState?: PublicState; enabled: boolean }) {
  const [state, action, pending] = useActionState(searchDocument, initialState);
  const labels = { document_type: "Document type", name: "Recipient", programme: "Programme", document_number: "Document number", issued_on: "Issue date" } as const;
  return <form action={action} className="gateway-form full-width">
    <label htmlFor="document-number">Document Number</label><input id="document-number" name="number" defaultValue={seed} autoComplete="off" autoCapitalize="characters" required minLength={12} maxLength={96} />
    <Button type="submit" disabled={pending || !enabled}>{pending ? "Verifying…" : "Verify"}</Button>
    <Feedback state={state} />
    {!enabled && !state.message && <p role="status" className="auth-feedback">Document verification is temporarily unavailable.</p>}
    {state.record && <dl>{Object.entries(labels).map(([key, label]) => <div key={key}><dt><strong>{label}</strong></dt><dd>{String(state.record?.[key] ?? "")}</dd></div>)}</dl>}
  </form>;
}
