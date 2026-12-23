export const internshipDeclaration =
  "I confirm that the submitted work is my own original work or properly attributed work. I understand the implementation, can explain the submitted evidence, and have not submitted fabricated certificates, screenshots or project results.";
export const internshipTabs = [
  "Overview",
  "My Internship",
  "Weekly Tasks",
  "Submit Work",
  "My Submissions",
  "External Certifications",
  "Learning Resources",
  "Schedule a Meet",
  "Contribution Opportunities",
  "Certificates & Documents",
  "Notifications",
  "Profile",
  "Help & Support",
] as const;
export type TaskRequirement = {
  id: string;
  title: string;
  instructions: string;
  required?: boolean;
  required_fields: string[];
  source_document_key?: string;
  source_page?: number;
  expected_evidence?: string;
  evidence_required?: boolean;
  allowed_evidence?: string[];
};
export type TaskEvidence = Record<
  string,
  {
    ready?: boolean;
    files?: string[];
    [key: string]: string | boolean | string[] | undefined;
  }
>;
export type InternshipSubmission = {
  id: string;
  status: string;
  attempt: number;
  task_evidence: TaskEvidence;
  submitted_at: string | null;
  originality_accepted_at: string | null;
  reviews: { feedback: string; status: string; reviewed_at: string }[];
};
export type InternshipWeek = {
  id: string;
  title: string;
  week: number;
  due_at: string;
  deadline_policy: string;
  task_requirements: TaskRequirement[];
  submissions: InternshipSubmission[];
};
export type InternshipFile = {
  id: string;
  name: string;
  mime: string;
  byte_size: number;
};
export type InternshipCredential = {
  id: string;
  option_id: string;
  status: string;
  version: number;
  file_id: string;
  learner_name: string;
  completed_on: string;
  credential_id: string;
  verification_url: string;
  feedback: string;
  reviewed_at: string;
};
export type InternshipDocument = {
  id: string;
  title: string;
  status: string;
  document_number: string;
  verification_token: string;
  document_type: string;
  recipient_display_name: string;
  programme_title: string;
  issued_on: string;
  internship_pdf_sha256?: string;
  template?: { body: string; version: string; signatory: string };
};
export type Meeting = {
  id: string;
  subject: string;
  week: number;
  task: string;
  problem: string;
  tried: string;
  issue: string;
  expected: string;
  actual: string;
  evidence: string;
  notes: string;
  status: string;
  preferred_at: string;
  confirmed_at: string | null;
  meet_url: string | null;
  mentor: string | null;
  feedback: string;
};
export type Opportunity = {
  id: string;
  title: string;
  description: string;
  skills: string;
  deliverables: string;
  apply_by: string;
  work_by: string;
  compensation: string;
  eligibility: string;
  positions: number;
  published: boolean;
};
export type Contribution = {
  id: string;
  opportunity_id: string;
  enrollment_id: string;
  reason: string;
  skills: string;
  portfolio: string;
  experience: string;
  availability: string;
  status: string;
  deliverable: string;
  feedback: string;
  payment_reference: string | null;
  paid_at: string | null;
};
export type InternshipState = {
  status: string;
  server_time?: string;
  enrollment: { id: string; status: string; start_date: string | null };
  profile: {
    name: string;
    student_id: string;
    phone: string;
    city: string;
    linkedin: string;
    github: string;
    version: number;
  };
  email: string;
  domain: { id: string; title: string };
  batch: {
    id: string;
    code: string;
    starts_at: string;
    ends_at: string | null;
  };
  enrollments: { id: string; title: string; batch: string }[];
  weeks: InternshipWeek[];
  files: InternshipFile[];
  options: {
    id: string;
    title: string;
    issuer: string;
    url: string;
    description: string;
  }[];
  credentials: InternshipCredential[];
  meetings: Meeting[];
  opportunities: Opportunity[];
  contributions: Contribution[];
  documents: InternshipDocument[];
  resources: {
    id: string;
    title: string;
    description: string;
    external_url: string | null;
    document_key?: string;
    document_version?: string;
    document_kind?: string;
    byte_size?: number;
  }[];
  notifications: {
    id: string;
    title: string;
    body: string;
    created_at: string;
    read_at: string | null;
  }[];
  eligibility: {
    eligible: boolean;
    reasons: string[];
    weeks_approved: number;
    credentials_verified: number;
    progress: number;
    available_at: string;
  };
};
export const internshipDate = (value: string | null | undefined) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }).format(new Date(value)) + " IST"
    : "Awaiting staff confirmation";
export function internshipFileMime(name: string, size: number) {
  if (
    size < 1 ||
    size > 50 * 1024 * 1024 ||
    name.length > 150 ||
    /[\\/\x00-\x1f]/.test(name)
  )
    return null;
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "zip") return "application/zip";
  if (
    ext &&
    [
      "txt",
      "md",
      "py",
      "js",
      "ts",
      "tsx",
      "jsx",
      "html",
      "css",
      "java",
      "c",
      "cpp",
      "h",
      "sql",
      "json",
      "ipynb",
      "csv",
      "r",
      "yaml",
      "yml",
      "xml",
      "ino",
      "scad",
    ].includes(ext)
  )
    return "text/plain";
  if (
    ext &&
    [
      "pbix",
      "step",
      "stp",
      "stl",
      "dwg",
      "dxf",
      "f3d",
      "f3z",
      "fig",
      "xlsx",
      "docx",
      "pptx",
      "apk",
      "blend",
      "slx",
      "mat",
      "kicad_pcb",
      "sch",
    ].includes(ext)
  )
    return "application/octet-stream";
  return null;
}

export function internshipTaskMissing(
  task: TaskRequirement,
  evidence: TaskEvidence[string] = {},
  files: InternshipFile[] = [],
): string[] {
  const missing: string[] = [];
  if (!evidence.ready) missing.push("Mark the task ready");
  for (const key of task.required_fields) {
    if (
      key === "files"
        ? !(evidence.files ?? []).some((id) => files.some((f) => f.id === id))
        : String(evidence[key] ?? "").trim().length < 2
    )
      missing.push("Add " + key);
  }
  for (const key of ["github", "demo", "drive", "linkedin", "video"]) {
    const value = String(evidence[key] ?? "");
    if (
      value &&
      (value.length > 1000 || !/^https:\/\/[^/\s@]+(?:\/[^\s]*)?$/.test(value))
    )
      missing.push("Use a valid HTTPS " + key + " link");
  }
  const allowed = task.allowed_evidence ?? ["files", "github", "demo", "drive"];
  const proof = allowed.some((key) =>
    key === "files"
      ? (evidence.files ?? []).some((id) => files.some((f) => f.id === id))
      : /^https:\/\/[^/\s@]+(?:\/[^\s]*)?$/.test(String(evidence[key] ?? "")),
  );
  if (task.evidence_required && !proof)
    missing.push("Attach an uploaded file or a valid evidence link");
  return missing;
}
