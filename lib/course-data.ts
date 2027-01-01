import "server-only";
import { cache } from "react";
import type { SubmissionVersion } from "@/lib/course-tasks";
import { publicDb, sessionDb } from "@/lib/supabase/server";
import {
  courseSlug,
  type CourseConfig,
  type CourseEnrollment,
  type Evidence,
  type ExamRecord,
} from "@/lib/course-model";

export const getPowerBi = cache(async function getPowerBi() {
  const db = publicDb();
  if (!db) return null;
  const { data: course } = await db
    .from("courses")
    .select("id,title,summary,course_configuration(*)")
    .eq("slug", courseSlug)
    .maybeSingle();
  if (!course) return null;
  const rawConfig = Array.isArray(course.course_configuration)
    ? course.course_configuration[0]
    : course.course_configuration;
  if (!rawConfig) return null;
  return {
    id: course.id,
    title: course.title,
    summary: course.summary,
    config: rawConfig as CourseConfig,
  };
});
export const courseSession = cache(async function courseSession(
  mutable = false,
) {
  const db = await sessionDb(mutable);
  const user = db ? (await db.auth.getUser()).data.user : null;
  return { db, user };
});
export const getCourseState = cache(async function getCourseState() {
  const { db, user } = await courseSession();
  if (!db || !user?.email_confirmed_at) return { kind: "signed-out" as const };
  const existing = await db
    .from("course_enrollments")
    .select(
      "id,course_id,user_id,certificate_name,name_confirmed_at,status,registration_completed_at",
    )
    .eq("user_id", user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  let enrollment = existing.data as CourseEnrollment | null;
  if (!enrollment) {
    const enrolled = await db.rpc("ssg_course_action", {
      p_action: "enroll",
      p_data: {},
    });
    if (enrolled.error || !enrolled.data?.id)
      return {
        kind: "unavailable" as const,
        message: enrolled.error?.message ?? "Course access is unavailable.",
      };
    enrollment = enrolled.data as CourseEnrollment;
  }
  const registration = await db.rpc("ssg_course_registration", {
    p_action: "state",
    p_data: {},
  });
  if (registration.error)
    return {
      kind: "unavailable" as const,
      message: "Your profile could not be checked. Please retry.",
    };
  if (!registration.data?.completed) return { kind: "registration" as const };
  const [evidence, exam, certificate, versions, dataset] = await Promise.all([
    db
      .from("course_evidence")
      .select(
        "id,slot,status,approval_method,feedback,object_path,submitted_at,current_version_id",
      )
      .eq("enrollment_id", enrollment.id),
    db
      .from("course_exam_results")
      .select("status,passed_at")
      .eq("enrollment_id", enrollment.id)
      .maybeSingle(),
    db
      .from("course_credentials")
      .select("issued_at,document_number")
      .eq("enrollment_id", enrollment.id)
      .maybeSingle(),
    db
      .from("course_submission_versions")
      .select("*")
      .eq("enrollment_id", enrollment.id)
      .order("version", { ascending: false }),
    db
      .from("course_datasets")
      .select("approved_at,description")
      .eq("course_id", enrollment.course_id)
      .maybeSingle(),
  ]);
  if (
    evidence.error ||
    exam.error ||
    certificate.error ||
    versions.error ||
    dataset.error
  )
    return {
      kind: "unavailable" as const,
      message: "Your saved course status could not be loaded. Please retry.",
    };
  return {
    kind: "ready" as const,
    user,
    enrollment,
    evidence: evidence.data as Evidence[],
    exam: exam.data as ExamRecord | null,
    certificate: certificate.data,
    versions: versions.data as SubmissionVersion[],
    dataset: dataset.data,
  };
});
