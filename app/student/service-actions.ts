"use server";

import { revalidatePath } from "next/cache";
import { studentContext } from "@/lib/student/data";
import { studentService } from "@/lib/student/services";
import { normalizeProfile, supportCategories } from "@/lib/student/service-format";
import { uuidPattern } from "@/lib/student/routes";

export async function sendSupport(enrollment: string, input: { key: string; subject?: string; category?: string; ticket?: string; message: string }) {
  if (!uuidPattern.test(enrollment) || !input || !uuidPattern.test(input.key) || typeof input.message !== "string") return { status: "invalid" };
  const message = input.message.trim();
  if (message.length < 2 || message.length > 2500) return { status: "invalid" };
  const ticket = input.ticket;
  const subject = typeof input.subject === "string" ? input.subject.trim() : "";
  const category = input.category ?? "";
  if (ticket ? !uuidPattern.test(ticket) : subject.length < 4 || subject.length > 140 || !Object.hasOwn(supportCategories, category)) return { status: "invalid" };
  const result = await studentService(await studentContext(enrollment), ticket ? "reply" : "ticket", { key: input.key, ticket, message, subject, category });
  if (result.status === "ok") revalidatePath("/student", "layout");
  return result;
}

export async function saveStudentProfile(enrollment: string, version: number, input: unknown) {
  const values = normalizeProfile(input);
  if (!values || !uuidPattern.test(enrollment) || !Number.isSafeInteger(version) || version < 0 || version > 999999999) return { status: "invalid" };
  const result = await studentService(await studentContext(enrollment), "profile_save", { ...values, version });
  if (result.status === "ok") revalidatePath("/student", "layout");
  return result;
}
