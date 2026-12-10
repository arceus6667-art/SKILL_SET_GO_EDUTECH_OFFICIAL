"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  searchDocument,
  submitApplication,
  submitContact,
  type PublicState,
} from "@/app/public-actions";
import { Button } from "@/components/ui/button";
import { CashfreeCheckout } from "@/components/cashfree-checkout";

const initial: PublicState = { message: "" };
const policyLinks = {
  terms: "/terms-and-conditions",
  privacy: "/privacy-policy",
  refund: "/refund-policy",
};
const policyLabels = {
  terms: "Terms and conditions",
  privacy: "Privacy policy",
  refund: "Refund policy",
};

function Feedback({ state }: { state: PublicState }) {
  return state.message ? (
    <p className="auth-feedback" role={state.ok ? "status" : "alert"}>
      {state.message}
    </p>
  ) : null;
}

function Honeypot() {
  return (
    <div hidden>
      <label htmlFor="website">Leave this field empty</label>
      <input id="website" name="website" autoComplete="off" tabIndex={-1} />
    </div>
  );
}

export function ApplyForm({
  domain,
  batch,
  policies,
  linkedinRequired,
}: {
  domain: string;
  batch: string;
  policies: { id: string; kind: keyof typeof policyLinks; version: string }[];
  linkedinRequired: boolean;
}) {
  const [state, action, pending] = useActionState(submitApplication, initial);
  if (state.ok && state.reference)
    return (
      <div>
        <Feedback state={state} />
        <p>
          Application reference <strong>{state.reference}</strong>
        </p>
        <CashfreeCheckout />
        <Link className="back-link" href="/payment/return">
          Resume or check payment status
        </Link>
      </div>
    );
  return (
    <form action={action} className="gateway-form full-width">
      <input type="hidden" name="domain" value={domain} />
      <input type="hidden" name="batch" value={batch} />
      <Honeypot />
      <label htmlFor="legal-name">Full legal name</label>
      <input
        id="legal-name"
        name="legal_name"
        autoComplete="name"
        required
        minLength={2}
        maxLength={140}
      />
      <div className="field-pair">
        <div>
          <label htmlFor="apply-email">Email address</label>
          <input
            id="apply-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        </div>
        <div>
          <label htmlFor="apply-phone">Phone number</label>
          <input
            id="apply-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            maxLength={23}
          />
        </div>
      </div>
      <div className="field-pair">
        <div>
          <label htmlFor="country">Country</label>
          <input
            id="country"
            name="country"
            autoComplete="country-name"
            required
            minLength={2}
            maxLength={140}
          />
        </div>
        <div>
          <label htmlFor="institution">College or institution</label>
          <input
            id="institution"
            name="institution"
            autoComplete="organization"
            required
            minLength={2}
            maxLength={140}
          />
        </div>
      </div>
      <div className="field-pair">
        <div>
          <label htmlFor="degree">Degree and specialization</label>
          <input
            id="degree"
            name="degree"
            required
            minLength={2}
            maxLength={140}
          />
        </div>
        <div>
          <label htmlFor="academic-year">Academic year</label>
          <input
            id="academic-year"
            name="academic_year"
            required
            maxLength={40}
          />
        </div>
      </div>
      <label htmlFor="linkedin">
        LinkedIn profile {linkedinRequired ? "" : "(optional)"}
      </label>
      <input
        id="linkedin"
        name="linkedin"
        type="url"
        autoComplete="url"
        required={linkedinRequired}
        maxLength={250}
      />
      <fieldset>
        <legend>Enrollment policies</legend>
        <ul>
          {policies.map(({ id, kind, version }) => (
            <li key={id}>
              <input type="hidden" name="policy" value={id} />
              <Link className="back-link" href={policyLinks[kind]}>
                {policyLabels[kind]} · {version}
              </Link>
            </li>
          ))}
        </ul>
        <label className="checkbox-line">
          <input type="checkbox" name="accepted" value="yes" required /> I have
          reviewed and accept the policy versions listed above.
        </label>
      </fieldset>
      <Button type="submit" disabled={pending}>
        {pending ? "Submitting…" : "Submit application"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function ContactForm({ enabled }: { enabled: boolean }) {
  const [state, action, pending] = useActionState(submitContact, initial);
  return (
    <form action={action} className="gateway-form full-width">
      <Honeypot />
      <label htmlFor="support-email">Email address</label>
      <input
        id="support-email"
        name="email"
        type="email"
        autoComplete="email"
        required
        maxLength={254}
      />
      <label htmlFor="support-subject">Subject</label>
      <input
        id="support-subject"
        name="subject"
        required
        minLength={4}
        maxLength={140}
      />
      <label htmlFor="support-category">Category</label>
      <select id="support-category" name="category" required defaultValue="">
        <option value="" disabled>
          Select a category
        </option>
        <option value="enrollment">Enrollment</option>
        <option value="login">Sign-in</option>
        <option value="assignments">Assignments</option>
        <option value="credentials">Credentials and verification</option>
        <option value="other">Other</option>
      </select>
      <label htmlFor="support-message">Message</label>
      <textarea
        id="support-message"
        name="message"
        required
        minLength={12}
        maxLength={2500}
      />
      {!enabled && (
        <p className="auth-feedback" role="status">
          The contact form is temporarily unavailable.
        </p>
      )}
      <Button type="submit" disabled={pending || !enabled}>
        {pending ? "Sending…" : "Send message"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function VerifyForm({
  seed = "",
  initialState = initial,
  enabled,
}: {
  seed?: string;
  initialState?: PublicState;
  enabled: boolean;
}) {
  const [state, action, pending] = useActionState(searchDocument, initialState);
  const labels = {
    document_type: "Document type",
    name: "Recipient",
    programme: "Programme",
    document_number: "Document number",
    issued_on: "Issue date",
    issuer: "Issuer",
    estimated_hours: "Estimated learning hours",
    status: "Current status",
  } as const;
  return (
    <form action={action} className="gateway-form full-width">
      <label htmlFor="document-number">Document Number</label>
      <input
        id="document-number"
        name="number"
        defaultValue={seed}
        autoComplete="off"
        autoCapitalize="characters"
        required
        minLength={12}
        maxLength={96}
      />
      <Button type="submit" disabled={pending || !enabled}>
        {pending ? "Verifying…" : "Verify"}
      </Button>
      <Feedback state={state} />
      {!enabled && !state.message && (
        <p role="status" className="auth-feedback">
          Document verification is temporarily unavailable.
        </p>
      )}
      {state.record && (
        <dl>
          {Object.entries(labels)
            .filter(([key]) => state.record?.[key] !== undefined)
            .map(([key, label]) => (
              <div key={key}>
                <dt>
                  <strong>{label}</strong>
                </dt>
                <dd>{String(state.record?.[key] ?? "")}</dd>
              </div>
            ))}
        </dl>
      )}
    </form>
  );
}
