import { certificateName, coursePortal } from "./course-model.ts";
export const courseRegistration = coursePortal.replace(
  /\/portal$/,
  "/registration",
);
export type CoursePolicy = {
  id: string;
  kind: "privacy" | "refund" | "terms";
  version: string;
  published_at: string;
};
export type RegistrationDetails = {
  name: string;
  phone: string;
  country: string;
  institution: string;
  degree: string;
  specialization: string;
  academic_year: string;
  linkedin: string;
};
export type RegistrationState = {
  enrollment_status?: "approved";
  issued_name_locked?: boolean;
  enrollment_id: string;
  completed: boolean;
  action_required?: string;
  name: string | null;
  email: string;
  profile: Omit<RegistrationDetails, "name">;
  policies: CoursePolicy[];
};
export function registrationErrors(value: Record<string, unknown>) {
  const errors: Partial<Record<keyof RegistrationDetails, string>> = {};
  if (!certificateName(value.name))
    errors.name = "Enter your official certificate name (2–160 characters).";
  if (!/^[0-9]{10}$/.test(String(value.phone ?? "").trim()))
    errors.phone = "Enter exactly 10 phone digits, without a country code.";
  for (const [key, label, min, max] of [
    ["country", "Country", 2, 80],
    ["institution", "College or institution", 2, 180],
    ["degree", "Degree", 2, 120],
    ["specialization", "Specialization", 2, 120],
    ["academic_year", "Academic year", 1, 40],
  ] as const) {
    const text = String(value[key] ?? "").trim();
    if (text.length < min || text.length > max || /\p{Cc}/u.test(text))
      errors[key] =
        `Enter a valid ${label.toLowerCase()} (${min}–${max} characters).`;
  }
  const linkedin = String(value.linkedin ?? "").trim();
  if (
    linkedin &&
    (linkedin.length > 1000 ||
      !/^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%.-]+\/?$/.test(
        linkedin,
      ))
  )
    errors.linkedin =
      "Use a public LinkedIn profile URL, or leave this optional field blank.";
  return errors;
}
export const policyLinks = {
  privacy: { label: "Privacy Policy", href: "/privacy-policy" },
  refund: { label: "Refund Policy", href: "/refund-policy" },
  terms: { label: "Terms and Conditions", href: "/terms-and-conditions" },
};
export function normalizePhoneInput(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 14 && digits.startsWith("0091")) return digits.slice(4);
  if (digits.length === 13 && digits.startsWith("910")) return digits.slice(3);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}
const emptyLinkedinPlaceholders = new Set([
  "na",
  "n/a",
  "none",
  "nil",
  "no",
  "-",
  "--",
  "not available",
  "not applicable",
  "dont have",
  "don't have",
]);
export function normalizeLinkedinInput(value: unknown): string {
  let text = String(value ?? "").trim();
  if (!text || emptyLinkedinPlaceholders.has(text.toLowerCase())) return "";
  if (/^([a-z]{1,3}\.)?linkedin\.com\/(mwlite\/)?in\//i.test(text)) {
    text = "https://" + text;
  }
  try {
    const parsed = new URL(text);
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      /^([a-z]{1,3}\.)?linkedin\.com$/i.test(parsed.hostname)
    ) {
      const cleanedPath = parsed.pathname
        .replace(/^\/mwlite(?=\/in\/)/i, "")
        .replace(/\/[a-z]{2}(?:-[a-z]{2})?\/?$/i, "")
        .replace(/\/+$/, "");
      if (/^\/in\/[A-Za-z0-9_%.-]+$/.test(cleanedPath)) {
        return `https://www.linkedin.com${cleanedPath}`;
      }
    }
  } catch {}
  return text;
}
export function registrationDetails(
  value: Record<string, unknown>,
): RegistrationDetails | null {
  const name = certificateName(value.name),
    phone = String(value.phone ?? "").trim();
  const fields = Object.fromEntries(
    [
      "country",
      "institution",
      "degree",
      "specialization",
      "academic_year",
      "linkedin",
    ].map((k) => [k, String(value[k] ?? "").trim()]),
  );
  if (!name || !/^[0-9]{10}$/.test(phone)) return null;
  for (const [key, min, max] of [
    ["country", 2, 80],
    ["institution", 2, 180],
    ["degree", 2, 120],
    ["specialization", 2, 120],
    ["academic_year", 1, 40],
  ] as const)
    if (
      fields[key].length < min ||
      fields[key].length > max ||
      /\p{Cc}/u.test(fields[key])
    )
      return null;
  if (
    fields.linkedin &&
    (fields.linkedin.length > 1000 ||
      !/^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_%.-]+\/?$/.test(
        fields.linkedin,
      ))
  )
    return null;
  return { name, phone, ...fields } as RegistrationDetails;
}
