"use server";

import { revalidatePath } from "next/cache";
import { studentContext } from "@/lib/student/data";
import { uuidPattern } from "@/lib/student/routes";

export async function markStudentNotifications(enrollment: string, notification?: string) {
  if (!uuidPattern.test(enrollment) || (notification !== undefined && !uuidPattern.test(notification))) return { ok: false };
  const { db } = await studentContext(enrollment);
  let update = db.from("student_notifications").update({ read_at: new Date().toISOString() }).eq("enrollment_id", enrollment).is("read_at", null);
  if (notification) update = update.eq("id", notification);
  const { error } = await update.abortSignal(AbortSignal.timeout(10000));
  if (!error) revalidatePath("/student", "layout");
  return { ok: !error };
}

export async function rememberStudentEnrollment(enrollment: string) {
  if (!uuidPattern.test(enrollment)) return { ok: false };
  const { db, userId } = await studentContext(enrollment);
  const update = () => db.from("student_preferences").update({ preferred_enrollment_id: enrollment }).eq("user_id", userId).select("user_id").abortSignal(AbortSignal.timeout(10000)).maybeSingle();
  const current = await update();
  if (current.error || current.data) return { ok: !current.error };
  const insert = await db.from("student_preferences").insert({ user_id: userId, preferred_enrollment_id: enrollment }).abortSignal(AbortSignal.timeout(10000));
  if (insert.error?.code === "23505") return { ok: !(await update()).error };
  return { ok: !insert.error };
}
