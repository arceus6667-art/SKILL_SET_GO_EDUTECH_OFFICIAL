export const courseSlug = "power-bi-applied-analytics";
export const coursePortal = `/courses/${courseSlug}/portal`;
export const courseReturnCookie = "ssg-course-return";
export function courseReturn(value: unknown): string | null {
  return value === coursePortal ? coursePortal : null;
}
export function certificateName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim();
  return ![
    "pending",
    "name pending",
    "unknown",
    "not provided",
    "n/a",
    "under review",
    "student",
  ].includes(name.toLowerCase()) &&
    [...name].length >= 2 &&
    [...name].length <= 160 &&
    !/\p{Cc}/u.test(name)
    ? name
    : null;
}
export type CourseConfig = {
  course_id: string;
  approval_mode?: "automatic" | "manual";
  issuer: string;
  estimated_minutes: number;
  external_courses: {
    slot: string;
    title: string;
    provider: string;
    minutes: number;
    url: string;
  }[];
};
export type ExternalCourse = CourseConfig["external_courses"][number];
export type CourseEnrollment = {
  course_id: string;
  id: string;
  user_id: string;
  certificate_name: string | null;
  name_confirmed_at: string | null;
  status: string;
  registration_completed_at?: string | null;
};
export type Evidence = {
  approval_method?: "manual" | "automatic" | "bulk_policy";
  current_version_id?: string;
  id: string;
  slot: string;
  status: string;
  feedback: string | null;
  object_path: string;
  submitted_at: string;
};
export type ExamRecord = { status: string; passed_at: string | null };
export function external2Course(
  config: Pick<CourseConfig, "external_courses"> | null | undefined,
): ExternalCourse | null {
  return (
    config?.external_courses.find((item) => item.slot === "external_2") ?? null
  );
}
export function needsExternal2AlternativeNotice(
  evidence: Pick<Evidence, "slot" | "status">[],
  config: Pick<CourseConfig, "external_courses"> | null | undefined,
): boolean {
  const course = external2Course(config);
  if (!course || course.provider !== "Simplilearn SkillUp") return false;
  const record = evidence.find((item) => item.slot === "external_2");
  return !record || record.status === "changes_requested";
}
export function externalProvidersSummary(
  config: Pick<CourseConfig, "external_courses"> | null | undefined,
): string {
  const providers = (config?.external_courses ?? [])
    .map((item) => item.provider.trim())
    .filter(Boolean);
  if (!providers.length) return "Two Simplilearn SkillUp courses";
  const unique = [...new Set(providers)];
  if (unique.length === 1 && providers.length === 2) {
    return `Two ${unique[0]} courses`;
  }
  return unique.join(" + ");
}
export function courseProgress(
  evidence: Pick<Evidence, "slot" | "status">[],
  exam: ExamRecord | null,
) {
  const approved = (slot: string) =>
    evidence.some((e) => e.slot === slot && e.status === "approved");
  const milestones = [
    approved("external_1"),
    approved("external_2"),
    [1, 2, 3].every((n) => approved(`practical_${n}`)),
    exam?.status === "passed" && Boolean(exam.passed_at),
  ];
  const complete = milestones.filter(Boolean).length;
  return { milestones, complete, percent: complete * 25 };
}
export const reviewLabel: Record<string, string> = {
  pending_review: "Pending review",
  changes_requested: "Changes requested",
  approved: "Approved",
  not_started: "Not submitted",
  not_available: "Not yet available",
  in_progress: "In progress",
  under_review: "Assessment submitted",
  passed: "Passed",
  failed: "Not passed",
};
