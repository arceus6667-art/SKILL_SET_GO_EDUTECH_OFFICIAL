"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { deliverCompletionEmails } from "@/lib/course-email-worker";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { verifyExamFile } from "@/lib/exam-server";
import { indiaSchedule } from "@/lib/exam-model";
import { coursePortal } from "@/lib/course-model";
export type ExamActionState = { message: string; ok?: boolean };
export async function examStaffAction(
  mode:
    | "schedule"
    | "question"
    | "import_bank"
    | "grade"
    | "retake"
    | "reopen_result"
    | "restore_credential",
  _previous: ExamActionState,
  form: FormData,
): Promise<ExamActionState> {
  const access = (await accountAccess(true)).status;
  if (!["admin", "reviewer"].includes(access))
    return { message: "Verified staff access is required." };
  if (
    ["question", "import_bank", "restore_credential"].includes(mode) &&
    access !== "admin"
  )
    return { message: "Administrator access is required." };
  const db = await sessionDb(true);
  if (!db) return { message: "Database unavailable." };
  let data: Record<string, unknown> = {};
  if (mode === "schedule") {
    const opens = indiaSchedule(form.get("opens_at")),
      last = form.get("no_closing_date") === "on"
        ? "infinity" : indiaSchedule(form.get("last_start_at"));
    if (!opens || !last || (last !== "infinity" && Date.parse(last) < Date.parse(opens)))
      return {
        message:
          "Use a valid opening time and last allowed start in Asia/Kolkata.",
      };
    data = {
      id: form.get("id"),
      title: form.get("title"),
      opens_at: opens,
      last_start_at: last,
      published: form.get("published") === "on",
    };
  }
  if (mode === "question")
    data = {
      id: form.get("id"),
      prompt: form.get("prompt"),
      choices: [0, 1, 2, 3].map((n) => form.get(`choice_${n}`)),
      correct_answer: Number(form.get("correct_answer")),
      active: form.get("active") === "on",
    };
  if (mode === "import_bank") {
    const file = form.get("bank");
    if (!(file instanceof File) || file.size > 128000)
      return {
        message: "Choose the private 30-question JSON bank (up to 128 KB).",
      };
    try {
      data = { questions: JSON.parse(await file.text()) };
    } catch {
      return { message: "The question bank is not valid JSON." };
    }
  }
  if (mode === "grade") {
    if (form.get("finalize_incomplete") === "on" && ["model", "metric", "visuals", "interpretation"].some(key => Number(form.get(key)) !== 0))
      return { message: "Marks were not published. Incomplete work gives 0/40; choose reviewed work to publish your entered marks." };
    const attemptId = String(form.get("attempt_id") ?? "");
    if (form.get("finalize_incomplete") !== "on" && form.get("external_review") !== "on") {
      const file = await db.rpc("ssg_exam_file", { p_attempt: attemptId });
      if (file.error || !file.data)
        return {
          message:
            "No completed dashboard is available. Finalize incomplete work with feedback, or wait for file verification.",
        };
      try {
        await verifyExamFile(db, file.data);
      } catch (error) {
        return {
          message:
            error instanceof Error
              ? error.message
              : "Dashboard verification failed.",
        };
      }
    }
    data = {
      attempt_id: attemptId,
      model: Number(form.get("model")),
      metric: Number(form.get("metric")),
      visuals: Number(form.get("visuals")),
      interpretation: Number(form.get("interpretation")),
      feedback: String(form.get("feedback") ?? ""),
      finalize_incomplete: form.get("finalize_incomplete") === "on",
      expected_graded_at: form.get("expected_graded_at"),
      reason: form.get("correction_reason"),
    };
  }
  if (["retake", "reopen_result", "restore_credential"].includes(mode))
    data = {
      attempt_id: form.get("attempt_id"),
      enrollment_id: form.get("enrollment_id"),
      reason: form.get("reason"),
    };
  const external = mode === "grade" && form.get("external_review") === "on";
  if (external) data = { ...data, external_review_confirmed: true,
    review_notes: form.get("external_review_notes"), interpretation: form.get("external_interpretation"),
    interpretation_marks: Number(form.get("interpretation")) };
  const { data: saved, error } = await db.rpc("ssg_exam_staff", {
    p_action: mode === "grade" && form.get("correction") === "on"
      ? external ? "correct_grade_external" : "correct_grade"
      : external ? "grade_external" : mode,
    p_data: data,
  });
  if (error)
    return {
      message:
        error.code === "P0001"
          ? error.message
          : "The change was not saved. Check the fields and refresh.",
    };
  after(async () => { await deliverCompletionEmails(); });
  revalidatePath("/admin/courses/exam");
  revalidatePath(coursePortal);
  return { message: mode === "grade"
    ? `Published: MCQs ${saved?.mcq_marks}/60 + Practical ${saved?.operation_marks}/40 = ${saved?.total}/100. ${saved?.credential_status === "valid" ? "Certificate is ready and leaderboard is updated." : saved?.passed ? "Passing marks saved. Remaining coursework approvals or credential restoration still require staff review." : "Not passed; no completion certificate is issued."} The student portal refreshes within 20 seconds while open, or immediately on its next focus.`
    : "Saved and recorded in the course audit log.", ok: true };
}
