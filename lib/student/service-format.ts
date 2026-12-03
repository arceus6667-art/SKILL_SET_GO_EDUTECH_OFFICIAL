import { validateWorkUrl } from "@/lib/student/learning-format";

export const credentialLabels = {
  offer_letter: { title: "Offer Letter", download: "Download Offer Letter", verify: "" },
  certificate_of_completion: { title: "Certificate of Completion", download: "Download Certificate", verify: "Verify Certificate" },
  letter_of_recommendation: { title: "Letter of Recommendation", download: "Download Recommendation", verify: "Verify Recommendation" },
  experience_letter: { title: "Experience Letter", download: "Download Experience Letter", verify: "Verify Experience Letter" },
  student_id_card: { title: "Student ID Card", download: "Download Student ID Card", verify: "" },
} as const;

export type CredentialKind = keyof typeof credentialLabels;
export type Progress = { required: number; submitted: number; assessed: number; passed: boolean; threshold: number | null; approval: "approved" | "revoked" | null };
export type DocumentRecord = { id: string; kind: string; issued: string; token: string; validity: "valid" | "revoked" | "expired"; downloadable: boolean };

export const supportCategories = { account: "Account access", assignments: "Internship assignments", resources: "Learning resources", assessment: "Assessment", certificates: "Certificates", payments: "Payments", technical: "Technical issues", general: "General inquiry" } as const;
export const supportStatuses: Record<string, string> = { open: "Open", in_progress: "In Progress", awaiting_student: "Awaiting Student", resolved: "Resolved", closed: "Resolved" };
export const profileFields = ["name", "phone", "city", "linkedin", "github"] as const;
export type ProfileFields = Record<typeof profileFields[number], string>;

export function credentialStatus(kind: CredentialKind, entitled: boolean, progress: Progress, document?: DocumentRecord) {
  if (document?.validity === "revoked") return { title: "Revoked", description: "This document was revoked. Contact academy support for details." };
  if (document?.validity === "expired") return { title: "Expired", description: "This document has expired. Contact academy support if you need an updated copy." };
  if (document?.validity === "valid") return { title: "Issued", description: document.downloadable ? "Your issued document is available." : "Your document was issued. The official PDF is unavailable for download." };
  if (!entitled) return { title: "Not entitled", description: "This enrollment has no recorded entitlement for this document. Contact support if you believe it should be included." };
  if (kind === "offer_letter" || kind === "student_id_card") return { title: "Eligible for issuance", description: "Your entitlement is recorded. Academy staff will issue the official document." };
  if (!progress.required || progress.submitted < progress.required) return { title: "Requirements incomplete", description: "Submit the mandatory assignments for all required weeks." };
  if (progress.assessed < progress.required) return { title: "Pending assessment", description: "The academy still needs to assess required work." };
  if (progress.threshold === null) return { title: "Pending completion policy", description: "Academy staff must set the passing criteria for this enrollment." };
  if (!progress.passed) return { title: "Requirements incomplete", description: "The mandatory assessments must meet the configured passing mark for this enrollment." };
  if (progress.approval !== "approved") return { title: "Pending completion approval", description: "Your assessed work meets the passing criteria. Academy approval is pending." };
  return { title: "Eligible for issuance", description: "Your completion is approved. Academy staff will issue the official document." };
}

export function normalizeProfile(input: unknown): ProfileFields | null {
  if (!input || typeof input !== "object") return null;
  const data = input as Partial<ProfileFields>;
  const value = (key: keyof ProfileFields) => typeof data[key] === "string" ? data[key].trim() : "";
  const name = value("name"), phone = value("phone"), city = value("city");
  const linkedin = value("linkedin"), github = value("github");
  if (name.length < 2 || name.length > 140 || city.length > 100 || /[\x00-\x1f\x7f]/.test(name + city)) return null;
  if (phone && (!/^\+?[0-9 ()-]{7,24}$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, "")))) return null;
  if (linkedin && (linkedin.length > 250 || !validateWorkUrl(linkedin, "demo") || !/^https:\/\/(?:www\.)?linkedin\.com\/in\/[a-z0-9_%.-]+\/?$/i.test(linkedin))) return null;
  if (github && (github.length > 250 || !validateWorkUrl(github, "demo") || !/^https:\/\/github\.com\/[a-z0-9-]+\/?$/i.test(github))) return null;
  return { name, phone, city, linkedin, github };
}

export function paymentAmount(amount: number, currency: string) {
  try {
    const format = new Intl.NumberFormat("en-IN", { style: "currency", currency });
    return format.format(amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
  } catch { return amount + " minor units (" + currency + ")"; }
}
