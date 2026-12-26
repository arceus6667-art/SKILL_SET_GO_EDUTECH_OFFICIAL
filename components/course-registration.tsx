"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { coursePortal } from "@/lib/course-model";
import {
  policyLinks,
  registrationDetails,
  registrationErrors,
  type RegistrationState,
  type RegistrationDetails,
} from "@/lib/course-registration";
export function CourseRegistrationForm({
  initial,
}: {
  initial: RegistrationState;
}) {
  const [details, setDetails] = useState<RegistrationDetails>({
    name: initial.name ?? "",
    phone: initial.profile.phone?.replace(/^\+91(?=[0-9]{10}$)/, "") ?? "",
    country: initial.profile.country ?? "",
    institution: initial.profile.institution ?? "",
    degree: initial.profile.degree ?? "",
    specialization: initial.profile.specialization ?? "",
    academic_year: initial.profile.academic_year ?? "",
    linkedin: initial.profile.linkedin ?? "",
  });
  const [policies, setPolicies] = useState(initial.policies),
    [accepted, setAccepted] = useState(false),
    [nameConfirmed, setNameConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const lock = useRef(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const errors = registrationErrors(details);
  const valid =
    Boolean(registrationDetails(details)) &&
    accepted &&
    nameConfirmed &&
    policies.length === 3;
  const labels: [keyof RegistrationDetails, string, string, number][] = [
    ["name", "Official certificate name", "text", 160],
    ["phone", "Phone number", "tel", 10],
    ["country", "Country", "text", 80],
    ["institution", "College or institution", "text", 180],
    ["degree", "Degree", "text", 120],
    ["specialization", "Specialization", "text", 120],
    ["academic_year", "Academic year", "text", 40],
    ["linkedin", "LinkedIn profile URL (optional)", "url", 1000],
  ];
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !valid) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/courses/registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...details,
          name_confirmed: nameConfirmed,
          accepted,
          policy_ids: policies.map((p) => p.id),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.policies) {
          setPolicies(result.policies);
          setAccepted(false);
        }
        throw Error(
          result.error || "Your registration could not be saved. Please retry.",
        );
      }
      window.location.replace(coursePortal + "?tab=home");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Your registration could not be saved. Please retry.",
      );
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <Card className="course-panel registration-card">
      <p className="eyebrow">Enrollment approved</p>
      <p>
        <strong>Edit your profile to proceed.</strong> Your course place is
        active. Confirm your official name and correct the required details
        below to open your portal.
      </p>
      {Object.keys(errors).length > 0 && (
        <div className="registration-issues" role="status">
          <strong>Details to complete or correct</strong>
          <ul>
            {Object.entries(errors).map(([key, error]) => (
              <li key={key}>
                <a href={`#registration-${key}`}>{error}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form onSubmit={submit} className="registration-form">
        <div className="registration-fields">
          <label>
            Google email
            <input
              value={initial.email}
              readOnly
              type="email"
              autoComplete="email"
            />
            <small>
              Verified by Google. This address cannot be changed here.
            </small>
          </label>
          {labels.map(([key, label, type, max]) => (
            <label key={key}>
              {label}
              <input
                id={`registration-${key}`}
                name={key}
                type={type}
                value={details[key]}
                onChange={(e) => {
                  setDetails((d) => ({ ...d, [key]: e.target.value }));
                  if (key === "name") setNameConfirmed(false);
                }}
                required={key !== "linkedin"}
                readOnly={key === "name" && initial.issued_name_locked}
                onBlur={() => setTouched((old) => ({ ...old, [key]: true }))}
                aria-invalid={touched[key] && Boolean(errors[key])}
                aria-describedby={
                  touched[key] && errors[key]
                    ? `registration-error-${key}`
                    : undefined
                }
                maxLength={max}
                minLength={
                  key === "phone"
                    ? 10
                    : key === "academic_year"
                      ? 1
                      : key === "linkedin"
                        ? undefined
                        : 2
                }
                pattern={key === "phone" ? "[0-9]{10}" : undefined}
                inputMode={key === "phone" ? "numeric" : undefined}
                autoComplete={
                  key === "name"
                    ? "name"
                    : key === "phone"
                      ? "tel-national"
                      : key === "country"
                        ? "country-name"
                        : key === "institution"
                          ? "organization"
                          : "off"
                }
                placeholder={
                  key === "phone"
                    ? "9876543210"
                    : key === "linkedin"
                      ? "https://www.linkedin.com/in/your-name"
                      : undefined
                }
                dir={key === "name" ? "auto" : undefined}
              />
              {touched[key] && errors[key] && (
                <small id={`registration-error-${key}`} role="alert">
                  {errors[key]}
                </small>
              )}
              {key === "name" && initial.issued_name_locked && (
                <small>
                  Your issued certificate name is locked. Contact staff for a
                  name correction.
                </small>
              )}
              {key === "phone" && (
                <small>
                  Enter your 10-digit phone number. No country code needed.
                </small>
              )}
            </label>
          ))}
        </div>
        <div className="course-name-preview">
          <span>Certificate name preview</span>
          <strong>
            <bdi>{details.name.trim() || "Your official name"}</bdi>
          </strong>
          <small>Power BI Applied Analytics · Skill Set Go Edutech</small>
        </div>
        <label className="registration-accept">
          <input
            type="checkbox"
            required
            checked={nameConfirmed}
            onChange={(e) => setNameConfirmed(e.target.checked)}
          />
          <span>
            I confirm that the name shown above is my official certificate name.
          </span>
        </label>
        <fieldset className="registration-policies">
          <legend>Review the current policy versions</legend>
          {policies.map((p) => (
            <p key={p.id}>
              <a
                href={policyLinks[p.kind].href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {policyLinks[p.kind].label} ↗
              </a>
              <small>
                Version {p.version} · Published{" "}
                {new Intl.DateTimeFormat("en-IN", {
                  dateStyle: "long",
                  timeZone: "Asia/Kolkata",
                }).format(new Date(p.published_at))}
              </small>
            </p>
          ))}
          {policies.length !== 3 && (
            <p role="alert">
              The current policies could not be loaded. Please retry before
              continuing.
            </p>
          )}
          <label className="registration-accept">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              required
            />
            <span>
              I have reviewed and accept the policy versions listed above.
            </span>
          </label>
        </fieldset>
        <Button type="submit" variant="accent" disabled={!valid || busy}>
          {busy
            ? "Saving registration…"
            : message
              ? "Retry · Continue to Portal"
              : "Continue to Portal"}
        </Button>
        <p role={message ? "alert" : "status"}>
          {message ||
            (!accepted
              ? "Review the listed policies and tick the acceptance checkbox to continue."
              : Object.keys(errors).length
                ? "Correct the details listed above to continue."
                : "Your course opens after your registration is saved.")}
        </p>
      </form>
    </Card>
  );
}
