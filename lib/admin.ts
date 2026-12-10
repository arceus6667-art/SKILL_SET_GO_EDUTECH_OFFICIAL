export const adminViews = {
  overview: "Overview",
  "students-records": "Students & records",
  enrollment: "Enrollment",
  batches: "Batches",
  "weekly-tracking": "Weekly tracking",
  candidates: "Candidates",
  applications: "Applications",
  tasks: "Tasks",
  resources: "Resources",
  submissions: "Submissions",
  documents: "Documents",
  payments: "Payments",
  "community-management": "Community Management",
  notifications: "Notifications",
  support: "Support",
  "email-automation": "Email Automation",
  "website-management": "Website Management",
} as const;
export type AdminView = keyof typeof adminViews;
export function adminView(value?: string): AdminView {
  return value && Object.hasOwn(adminViews, value)
    ? (value as AdminView)
    : "overview";
}
export function adminFilter(query: {
  q?: string;
  page?: string;
  batch?: string;
  domain?: string;
}) {
  const page = Math.max(
    1,
    Math.min(10001, Number.parseInt(query.page || "1", 10) || 1),
  );
  const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  return {
    q: (query.q || "").slice(0, 120),
    offset: (page - 1) * 10,
    limit: 10,
    ...(uuid.test(query.batch || "") ? { batch: query.batch } : {}),
    ...(uuid.test(query.domain || "") ? { domain: query.domain } : {}),
  };
}
export const adminColumns: Record<string, string[]> = {
  "students-records": [
    "name",
    "student_id",
    "email",
    "domain",
    "batch",
    "week_1",
    "week_2",
    "week_3",
    "week_4",
    "payment",
    "status",
  ],
  "weekly-tracking": [
    "name",
    "student_id",
    "domain",
    "batch",
    "week_1",
    "week_2",
    "week_3",
    "week_4",
    "submitted",
    "assessed",
  ],
  applications: ["name", "email", "domain", "batch", "status", "reference"],
  enrollment: ["name", "email", "domain", "batch", "status", "reference"],
  payments: [
    "name",
    "email",
    "amount_minor",
    "currency",
    "provider_status",
    "review_status",
    "provider_reference",
  ],
  candidates: ["name", "email", "student_id", "domain", "batch", "status"],
  batches: [
    "code",
    "opens_at",
    "closes_at",
    "starts_at",
    "capacity",
    "registration_mode",
  ],
  documents: [
    "document_number",
    "document_type",
    "name",
    "programme",
    "status",
    "issued_on",
  ],
  support: ["reference", "subject", "category", "status", "created_at"],
  tasks: ["title", "week", "batch", "domain", "published_at"],
  resources: ["title", "category", "file_type", "published_at"],
  submissions: [
    "title",
    "student_id",
    "week",
    "batch",
    "domain",
    "status",
    "attempt",
    "submitted_at",
  ],
  "community-management": ["title", "published", "starts_at", "ends_at"],
  notifications: ["title", "kind", "read_at", "created_at"],
  "email-automation": [
    "application_reference",
    "status",
    "attempts",
    "created_at",
  ],
  "website-management": [
    "title",
    "category",
    "published",
    "enrollment_enabled",
    "kind",
    "version",
    "published_at",
  ],
};
export const adminMetrics = [
  ["registeredStudents", "Registered students"],
  ["existingCandidates", "Legacy candidates"],
  ["paidCandidates", "Paid enrollment candidates"],
  ["activeCandidates", "Active candidates"],
  ["approvedCompletions", "Approved completions"],
  ["assessedSubmissions", "Assessed submissions"],
  ["offerLetters", "Published Offer Letters"],
  ["enrolledStudents", "Enrolled students"],
  ["withSubmissions", "Students with submissions"],
  ["fourWeeks", "All four weeks submitted"],
  ["awaitingReview", "Projects awaiting review"],
  ["paymentsAwaiting", "Payment claims awaiting review"],
  ["verifiedTotal", "Verified payment total"],
  ["completionDocuments", "Published completion documents"],
];
export function csvRecords(
  rows: Record<string, unknown>[],
  columns = adminColumns["students-records"],
) {
  const escape = (value: unknown) => {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[\s]*[=+@-]|^[\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [columns, ...rows.map((row) => columns.map((key) => row[key]))]
    .map((row) => row.map(escape).join(","))
    .join("\r\n");
}
