"use server";

import { revalidatePath } from "next/cache";
import { studentContext } from "@/lib/student/data";
import { studentAssignmentAction, workPayload } from "@/lib/student/learning";
import { uuidPattern } from "@/lib/student/routes";

export async function updateAssignment(enrollment: string, assignment: string, action: "draft" | "submit" | "withdraw", input: { notes?: unknown; report?: unknown; links?: unknown; attempt?: unknown }) {
  if (!uuidPattern.test(enrollment) || !uuidPattern.test(assignment) || !["draft", "submit", "withdraw"].includes(action)) return { status: "invalid" };
  const data = workPayload(input);
  if (!data) return { status: "invalid_url" };
  const context = await studentContext(enrollment);
  const result = await studentAssignmentAction(context, assignment, action, data);
  if (result.status === "ok") revalidatePath("/student", "layout");
  return result;
}
