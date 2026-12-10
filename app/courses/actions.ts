"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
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

export async function uploadCourseEvidence(
  slot: string,
  _previous: CourseActionState,
  form: FormData,
): Promise<CourseActionState> {
  if (!/^(external_[12]|practical_[123])$/.test(slot))
    return { message: "Unknown submission." };
  const file = form.get("file");
  if (
    !(file instanceof File) ||
    file.type !== "application/pdf" ||
    file.size < 5 ||
    file.size > 3 * 1024 * 1024 ||
    (await file.slice(0, 5).text()) !== "%PDF-"
  )
    return { message: "Choose a PDF document up to 3 MB." };
  const { db, user } = await courseSession(true);
  if (!db || !user?.email_confirmed_at)
    return { message: "Sign in with Google again to upload." };
  const enrolled = await db.rpc("ssg_course_action", {
    p_action: "enroll",
    p_data: {},
  });
  if (enrolled.error || !enrolled.data?.name_confirmed_at)
    return { message: "Confirm your certificate name before uploading." };
  const path = `${enrolled.data.id}/${randomUUID()}.pdf`;
  const upload = await db.storage
    .from("course-evidence")
    .upload(path, file, { contentType: "application/pdf", upsert: false });
  if (upload.error)
    return { message: "Upload failed. Check your connection and try again." };
  const submitted = await db.rpc("ssg_course_action", {
    p_action: "submit",
    p_data: { slot, object_path: path },
  });
  if (submitted.error) {
    await db.storage.from("course-evidence").remove([path]);
    return {
      message:
        "This submission could not be saved. Refresh to check whether it is already pending or approved.",
    };
  }
  revalidatePath(coursePortal);
  revalidatePath("/admin/courses");
  return {
    message: "PDF submitted for staff review. Progress updates after approval.",
    ok: true,
  };
}

export async function courseStaffAction(
  mode: "configure" | "review",
  _previous: CourseActionState,
  form: FormData,
): Promise<CourseActionState> {
  if ((await accountAccess(true)).status !== "admin")
    return { message: "Verified administrator access is required." };
  const { db } = await courseSession(true);
  if (!db) return { message: "Database unavailable." };
  const data =
    mode === "configure"
      ? {
          external_courses: [1, 2].map((n) => ({
            slot: `external_${n}`,
            title: String(form.get(`title_${n}`) ?? "").trim(),
            provider: "Infosys Springboard",
            minutes: Number(form.get(`minutes_${n}`)),
            url: String(form.get(`url_${n}`) ?? "").trim(),
          })),
        }
      : {
          id: form.get("id"),
          object_path: form.get("object_path"),
          status: form.get("status"),
          feedback: String(form.get("feedback") ?? "").slice(0, 2001),
        };
  const { error } = await db.rpc("ssg_course_action", {
    p_action: mode,
    p_data: data,
  });
  if (error)
    return {
      message:
        mode === "configure"
          ? "Check both titles, positive durations, and the full Infosys sign-in destination links."
          : "Review was not saved. Add feedback for requested changes, or refresh if this record changed.",
    };
  for (const path of [
    "/courses",
    "/courses/power-bi-applied-analytics",
    coursePortal,
    "/admin/courses",
  ])
    revalidatePath(path);
  return { message: "Changes saved.", ok: true };
}
