"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { deliverCompletionEmails } from "@/lib/course-email-worker";
import { accountAccess } from "@/lib/auth";
import { courseSession } from "@/lib/course-data";
import { certificateName, coursePortal } from "@/lib/course-model";
export type CourseActionState = { message: string; ok?: boolean };

export async function confirmCourseName(
  _previous: CourseActionState,
  form: FormData,
): Promise<CourseActionState> {
  const name = certificateName(form.get("name"));
  if (
    !name ||
    name !== certificateName(form.get("confirm_name")) ||
    form.get("confirmed") !== "on"
  )
    return {
      message:
        "Enter the same official name twice and confirm the certificate preview.",
    };
  const { db, user } = await courseSession(true);
  if (!db || !user?.email_confirmed_at)
    return { message: "Continue with Google to save your name." };
  const { error } = await db.rpc("ssg_course_action", {
    p_action: "name",
    p_data: { name, confirm_name: name, confirmed: true },
  });
  if (error)
    return {
      message:
        "Your name could not be saved. If your certificate has been issued, contact staff for a correction.",
    };
  revalidatePath(coursePortal);
  return {
    message: "Certificate name confirmed. Your course is ready.",
    ok: true,
  };
}

export async function courseStaffAction(
  mode: "configure" | "review" | "approve_dataset",
  _previous: CourseActionState,
  form: FormData,
): Promise<CourseActionState> {
  const access = (await accountAccess(true)).status;
  if (
    mode === "review"
      ? !["admin", "reviewer"].includes(access)
      : access !== "admin"
  )
    return { message: "Verified administrator access is required." };
  const { db } = await courseSession(true);
  if (!db) return { message: "Database unavailable." };
  const data =
    mode === "configure"
      ? {
          external_courses: [1, 2].map((n) => ({
            slot: `external_${n}`,
            title: String(form.get(`title_${n}`) ?? "").trim(),
            provider: String(form.get(`provider_${n}`) ?? "").trim(),
            minutes: Number(form.get(`minutes_${n}`)),
            url: String(form.get(`url_${n}`) ?? "").trim(),
          })),
        }
      : {
          id: form.get("id"),
          submission_id: form.get("submission_id"),
          admin_note: String(form.get("admin_note") ?? "").slice(0, 4001),
          checklist: Object.fromEntries(
            form.getAll("checklist").map((key) => [String(key), true]),
          ),
          status: form.get("status"),
          feedback: String(form.get("feedback") ?? "").slice(0, 4001),
        };
  const { error } = await db.rpc("ssg_course_action", {
    p_action: mode,
    p_data: data,
  });
  if (error)
    return {
      message:
        mode === "configure"
          ? "Check both titles, providers, durations and approved course destination links."
          : "Review was not saved. Add feedback for requested changes, or refresh if this record changed.",
    };
  after(async () => { await deliverCompletionEmails(); });
  for (const path of [
    "/courses",
    "/courses/power-bi-applied-analytics",
    coursePortal,
    "/admin/courses",
  ])
    revalidatePath(path);
  return { message: "Changes saved.", ok: true };
}

export async function courseApprovalPolicyAction(
  mode: "set_mode" | "approve_all",
  _previous: CourseActionState,
  form: FormData,
): Promise<CourseActionState> {
  if ((await accountAccess(true)).status !== "admin")
    return { message: "Verified administrator MFA is required." };
  const { db } = await courseSession(true);
  if (!db) return { message: "Database unavailable. Retry." };
  const result = await db.rpc("ssg_course_approval_admin", {
    p_data: { action: mode, mode: form.get("mode") },
  });
  if (result.error)
    return { message: "Approval settings were not saved. Refresh and retry." };
  after(async () => { await deliverCompletionEmails(); });
  revalidatePath("/admin/courses");
  revalidatePath(coursePortal);
  return {
    ok: true,
    message: `${result.data.mode === "automatic" ? "Automatic" : "Manual"} mode. ${result.data.accepted} current submissions accepted. Existing exam marks were preserved.`,
  };
}
