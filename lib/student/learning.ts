import "server-only";
import { cache } from "react";
import type { StudentContext } from "@/lib/student/data";
import { validateWorkUrl } from "@/lib/student/learning-format";

export type Resource = { id: string; title: string; description: string | null; category: string; file_type: string; action: "open" | "download"; domain_id: string | null; batch_id: string | null; module_id: string | null; external_url: string | null; storage_path: string | null };
export type SubmissionFile = { id: string; original_name: string; byte_size: number; object_path: string; abandoned_at: string | null; ready?: boolean };
export type Review = { id: string; status: string; marks: number | null; max_marks: number; feedback: string | null; requirements: string | null; reviewed_at: string };
export type Attempt = { id: string; attempt: number; status: string; notes: string; written_report: string; links: Record<string, string>; submitted_at: string | null; files: SubmissionFile[]; reviews: Review[] };

const timeout = () => AbortSignal.timeout(10000);
function check(error: unknown) { if (error) throw new Error("Tasks or resources could not be loaded."); }

export const learningModules = cache(async ({ db, enrollment }: StudentContext) => {
  const r = await db.from("weekly_modules").select("id,week_number,title,required").match({ batch_id: enrollment.batch_id, domain_id: enrollment.domain_id }).order("week_number").abortSignal(timeout());
  check(r.error);
  return r.data ?? [];
});

export const learningResources = cache(async (context: StudentContext) => {
  const { db, enrollment } = context;
  const modules = await learningModules(context);
  const query = db.from("learning_resources").select("id,title,description,category,file_type,action,domain_id,batch_id,module_id,external_url,storage_path")
    .or("domain_id.is.null,domain_id.eq." + enrollment.domain_id).or("batch_id.is.null,batch_id.eq." + enrollment.batch_id);
  const scoped = modules.length ? query.or("module_id.is.null,module_id.in.(" + modules.map((m) => m.id).join(",") + ")") : query.is("module_id", null);
  const r = await scoped.order("title").abortSignal(timeout());
  check(r.error);
  return (r.data ?? []) as Resource[];
});

export async function assignmentWork(context: StudentContext) {
  const { db, enrollment } = context;
  const [modules, assignments, resources, attempts] = await Promise.all([
    learningModules(context),
    db.from("assignments").select("id,module_id,title,required,due_at,objectives,instructions,practical_tasks,deliverables,submission_requirements,max_marks,submission_methods,max_file_bytes,deadline_policy,extensions_allowed,withdrawal_allowed").match({ batch_id: enrollment.batch_id, domain_id: enrollment.domain_id }).order("title").abortSignal(timeout()),
    learningResources(context),
    db.from("submissions").select("id,assignment_id,attempt,status,notes,written_report,links,submitted_at").eq("enrollment_id", enrollment.id).order("attempt", { ascending: false }).abortSignal(timeout()),
  ]);
  check(assignments.error ?? attempts.error);
  return { modules, assignments: assignments.data ?? [], resources, attempts: attempts.data ?? [] };
}

export async function assignmentDetails(context: StudentContext, id: string, work: Awaited<ReturnType<typeof assignmentWork>>) {
  const { db } = context;
  const selected = work.attempts.filter((item) => item.assignment_id === id);
  const ids = selected.map((item) => item.id);
  const [relations, files, reviews] = await Promise.all([
    db.from("assignment_resources").select("resource_id,is_guide").eq("assignment_id", id).abortSignal(timeout()),
    ids.length ? db.from("submission_files").select("id,submission_id,original_name,byte_size,object_path,abandoned_at").in("submission_id", ids).is("abandoned_at", null).order("created_at").abortSignal(timeout()) : null,
    ids.length ? db.from("submission_reviews").select("id,submission_id,status,marks,max_marks,feedback,requirements,reviewed_at").in("submission_id", ids).order("reviewed_at", { ascending: false }).abortSignal(timeout()) : null,
  ]);
  check(relations.error ?? files?.error ?? reviews?.error);
  const attempts: Attempt[] = await Promise.all(selected.map(async (attempt) => ({
    ...attempt, links: attempt.links as Record<string, string>,
    files: await Promise.all((files?.data ?? []).filter((file) => file.submission_id === attempt.id).map(async (file) => {
      if (attempt.status !== "draft") return { ...file, ready: true };
      const exists = await db.storage.from("assignment-submissions").exists(file.object_path);
      return { ...file, ready: exists.data === true };
    })),
    reviews: (reviews?.data ?? []).filter((review) => review.submission_id === attempt.id),
  })));
  const links = new Map((relations.data ?? []).map((relation) => [relation.resource_id, relation.is_guide]));
  const assignment = work.assignments.find((item) => item.id === id);
  return {
    attempts, links,
    resources: work.resources.filter((resource) => links.has(resource.id)
      || (resource.category !== "guide" && (!resource.module_id || resource.module_id === assignment?.module_id))),
  };
}

export type WorkflowResult = { status: string; attempt?: string; file?: string; path?: string; paths?: string[] };
export async function studentAssignmentAction(context: StudentContext, assignment: string, action: string, data: Record<string, unknown> = {}): Promise<WorkflowResult> {
  const r = await context.db.rpc("ssg_assignment_student", { p_enrollment: context.enrollment.id, p_assignment: assignment, p_action: action, p_data: data }).abortSignal(timeout());
  return r.error || !r.data ? { status: "unavailable" } : r.data as WorkflowResult;
}

export function workPayload(input: { notes?: unknown; report?: unknown; links?: unknown; attempt?: unknown }) {
  const notes = typeof input.notes === "string" ? input.notes : "";
  const report = typeof input.report === "string" ? input.report : "";
  if (notes.length > 4000 || report.length > 16000) return null;
  const links: Record<string, string> = {};
  if (input.links && typeof input.links === "object" && !Array.isArray(input.links)) {
    for (const [kind, value] of Object.entries(input.links)) {
      if (typeof value !== "string" || !["github", "drive", "demo"].includes(kind)) return null;
      if (!value.trim()) continue;
      const url = validateWorkUrl(value.trim(), kind);
      if (!url) return null;
      links[kind] = url;
    }
  }
  return { notes, report, links, attempt: typeof input.attempt === "string" ? input.attempt : null };
}
