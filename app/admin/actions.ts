"use server";
import { after } from "next/server";
import { runAutomation } from "@/lib/automation/worker";
import { revalidatePath } from "next/cache";
import { getAdminAccess, uuid } from "@/lib/admin/data";
import { sessionDb } from "@/lib/supabase/server";
import { parseCandidateCsv } from "@/lib/admin/csv";

export type MutationState = { message?: string; ok?: boolean };

export async function manageRecord(_: MutationState, form: FormData): Promise<MutationState> {
  const access = await getAdminAccess();
  if (access.status !== "admin" || !["super_admin","administrator"].includes(access.staffRole)) return { message: "This account cannot change these records." };
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const action = field("operation");
  if (action === "invite") return { message: "Email invitations are paused. Ask the student to return using Google after enrollment approval." };
  const id = uuid(field("id"));
  const data: Record<string, unknown> = { id, decision: field("decision"), notes: field("notes") };
  if (action === "import") {
    const batch = uuid(field("batch"));
    if (!batch) return { message: "Select a batch." };
    data.batch = batch;
    const file = form.get("csv");
    try {
      data.rows = file instanceof File && file.size ? await parseCandidateCsv(file) :
        [{ name: field("name"), email: field("email"), domain: uuid(field("domain")), linkedin: field("linkedin"), motivation: field("motivation") }];
    } catch { return { message: "Use a CSV with name, email and domain_id headers and up to 100 data rows." }; }
  } else if (!id) return { message: "Select a valid record." };
  if (action === "save-profile") {
    for (const key of ["name","phone","city","linkedin","github"]) data[key] = field(key);
  }
  if (action === "approve") data.start = field("start") || null;
  if (action === "assign-domain") {
    data.batch = uuid(field("batch")); data.domain = uuid(field("domain")); data.enrollment = uuid(field("enrollment")); data.start = field("start") || null;
  }
  if (action === "configure-batch") {
    for (const key of ["opens","closes","starts"]) data[key] = field(key) ? field(key) + "+05:30" : null;
    for (const key of ["capacity", "published", "open"]) data[key] = field(key) || null;
  }
  const db = await sessionDb();
  if (!db) return { message: "Administration is temporarily unavailable." };
  const { data: result, error } = await db.rpc("ssg_admin_write", { p_action: action, p_data: data }).abortSignal(AbortSignal.timeout(12000));
  if (error || result?.status !== "ok") {
    const messages: Record<string, string> = { unpaid: "A verified payment and staff payment review are required.", full: "This batch has reached capacity.",
      locked: "The record is locked to protect its history.", policies: "The candidate’s policy acceptances are missing.",
      missing: "The record or eligible enrollment was not found.", denied: "This account cannot change these records.", invalid: "Check the form values." };
    return { message: messages[result?.status] ?? "The changes could not be saved. Check the values and try again." };
  }
  if (action === "approve") after(async()=>{await runAutomation();});
  revalidatePath("/admin", "layout");
  if (action === "configure-batch") { revalidatePath("/"); revalidatePath("/register"); }
  return { ok: true, message: action === "import" ? result.added + " new registration records saved."
    : action === "approve" ? "Enrollment approved. The student can sign in with Google to get their User ID." : "Changes saved." };
}
