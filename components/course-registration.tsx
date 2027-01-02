"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { coursePortal } from "@/lib/course-model";
import {
  normalizeLinkedinInput,
  normalizePhoneInput,
  policyLinks,
  registrationDetails,
  registrationErrors,
  type RegistrationState,
  type RegistrationDetails,
} from "@/lib/course-registration";

const requiredFieldKeys: (keyof RegistrationDetails)[] = [
  "name",
  "phone",
  "country",
  "institution",
  "degree",
  "specialization",
  "academic_year",
];

export function CourseRegistrationForm({
  initial,
}: {
  initial: RegistrationState;
}) {
  const [details, setDetails] = useState<RegistrationDetails>({
    name: initial.name ?? "",
    phone: normalizePhoneInput(initial.profile.phone),
    country: initial.profile.country ?? "",
    institution: initial.profile.institution ?? "",
    degree: initial.profile.degree ?? "",
    specialization: initial.profile.specialization ?? "",
    academic_year: initial.profile.academic_year ?? "",
    linkedin: normalizeLinkedinInput(initial.profile.linkedin),
  });
  const [policies, setPolicies] = useState(initial.policies),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const lock = useRef(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const normalizedDetails: RegistrationDetails = {
    ...details,
    phone: normalizePhoneInput(details.phone),
    linkedin: normalizeLinkedinInput(details.linkedin),
  };
  const errors = registrationErrors(normalizedDetails);
  const valid =
    Boolean(registrationDetails(normalizedDetails)) &&
    confirmed &&
    policies.length === 3;
  const labels: [keyof RegistrationDetails, string, string, number][] = [
    ["name", "Official certificate name *", "text", 160],
    ["phone", "Phone number (10 digits) *", "tel", 20],
    ["country", "Country *", "text", 80],
    ["institution", "College or institution *", "text", 180],
    ["degree", "Degree *", "text", 120],
    ["specialization", "Specialization *", "text", 120],
    ["academic_year", "Academic year *", "text", 40],
    ["linkedin", "LinkedIn profile URL (optional)", "url", 1000],
  ];
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    if (!valid) {
      setTouched({
        name: true,
        phone: true,
        country: true,
        institution: true,
        degree: true,
        specialization: true,
        academic_year: true,
        linkedin: true,
      });
      const firstInvalid = [...requiredFieldKeys, "linkedin"].find(
        (key) => errors[key as keyof RegistrationDetails],
      );
      if (firstInvalid) {
        setMessage(
          errors[firstInvalid as keyof RegistrationDetails] ??
            "Please complete all required fields.",
        );
        document.getElementById(`registration-${firstInvalid}`)?.focus();
        return;
      }
      if (!confirmed) {
        setMessage(
          "Tick the confirmation checkbox below to complete registration and open your portal.",
        );
        document.getElementById("registration-confirm-all")?.focus();
        return;
      }
      if (policies.length !== 3) {
        setMessage(
          "The current policies could not be loaded. Refresh this page and try again.",
        );
      }
      return;
    }
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/courses/registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...normalizedDetails,
          name_confirmed: confirmed,
          accepted: confirmed,
          policy_ids: policies.map((p) => p.id),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.policies) {
          setPolicies(result.policies);
          setConfirmed(false);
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
        <strong>Complete your profile to enter the portal.</strong> Fill in all
        required fields below (LinkedIn is optional), tick the single
        confirmation checkbox, and your course opens immediately.
      </p>
      {Object.keys(errors).length > 0 && (
        <div className="registration-issues" role="status">
          <strong>Required details to complete</strong>
          <ul>
            {Object.entries(errors).map(([key, error]) => (
              <li key={key}>
                <a href={`#registration-${key}`}>{error}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form onSubmit={submit} className="registration-form" noValidate>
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
                  const next =
                    key === "phone"
                      ? normalizePhoneInput(e.target.value)
                      : e.target.value;
                  setDetails((d) => ({ ...d, [key]: next }));
                }}
                required={key !== "linkedin"}
                readOnly={key === "name" && initial.issued_name_locked}
                onBlur={() => {
                  if (key === "linkedin") {
                    setDetails((d) => ({
                      ...d,
                      linkedin: normalizeLinkedinInput(d.linkedin),
                    }));
                  }
                  setTouched((old) => ({ ...old, [key]: true }));
                }}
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
                  Enter your 10-digit phone number (no country code needed).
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
        <fieldset className="registration-policies">
          <legend>Policies &amp; final confirmation</legend>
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
              id="registration-confirm-all"
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              required
            />
            <span>
              I confirm that my official certificate name and required details
              above are accurate, and I accept the policy versions listed above.
            </span>
          </label>
        </fieldset>
        <Button type="submit" variant="accent" disabled={busy}>
          {busy
            ? "Saving registration…"
            : message
              ? "Retry · Complete Registration & Enter Portal"
              : "Complete Registration & Enter Portal"}
        </Button>
        <p role={message ? "alert" : "status"}>
          {message ||
            (Object.keys(errors).length
              ? "Fill in all required fields above (LinkedIn is optional)."
              : !confirmed
                ? "Tick the single confirmation checkbox above to complete registration."
                : "Ready! Click the button above to enter your course portal immediately.")}
        </p>
      </form>
    </Card>
  );
}
