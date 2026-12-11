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
  enrollment_id: string;
  completed: boolean;
  name: string | null;
  email: string;
  profile: Omit<RegistrationDetails, "name">;
  policies: CoursePolicy[];
};
export const policyLinks = {
  privacy: { label: "Privacy Policy", href: "/privacy-policy" },
  refund: { label: "Refund Policy", href: "/refund-policy" },
  terms: { label: "Terms and Conditions", href: "/terms-and-conditions" },
};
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
