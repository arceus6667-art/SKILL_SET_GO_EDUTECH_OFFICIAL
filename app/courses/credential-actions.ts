"use server";
import { revalidatePath } from "next/cache";
import { courseSession } from "@/lib/course-data";
import { coursePortal } from "@/lib/course-model";
export async function requestCourseCredential() {
  const { db, user } = await courseSession(true);
  if (!db || !user) return { message: "Sign in with Google again." };
  const { error } = await db.rpc("ssg_course_credential", { p_issue: true });
  if (error)
    return {
      message:
        "Your completion requirements are not yet finalized. Staff can review any missing item.",
    };
  revalidatePath(coursePortal);
  return { message: "Your issued certificate is ready." };
}
