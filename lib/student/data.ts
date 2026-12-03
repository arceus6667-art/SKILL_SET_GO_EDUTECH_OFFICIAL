import "server-only";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";

const verifyAccount = cache(accountAccess);
const openDb = cache(sessionDb);
const signal = () => AbortSignal.timeout(10000);
const check = (error: unknown) => { if (error) throw new Error("Student workspace data could not be loaded."); };

export const studentContext = cache(async (requested?: string) => {
  const access = await verifyAccount();
  switch (access.status) {
    case "signed-out": redirect("/login");
    case "new": redirect("/register");
    case "pending":
    case "suspended": redirect("/auth/status?state=" + access.status);
    case "unavailable": throw new Error("Student authorization is temporarily unavailable.");
    case "student": break;
    default: redirect("/auth/status?state=staff");
  }
  const db = await openDb();
  if (!db) throw new Error("Student workspace is temporarily unavailable.");
  const preference = requested === undefined ? await db.from("student_preferences").select("preferred_enrollment_id").eq("user_id", access.userId).abortSignal(signal()).maybeSingle() : null;
  check(preference?.error);
  const enrollments = access.enrollments.flatMap((item) => item.domain && item.batch ? [{ ...item, domain: item.domain, batch: item.batch }] : []);
  const enrollment = requested !== undefined ? enrollments.find((candidate) => candidate.id === requested)
    : enrollments.find((candidate) => candidate.id === preference?.data?.preferred_enrollment_id) ?? enrollments[0];
  if (!enrollment) {
    if (requested !== undefined) notFound();
    throw new Error("Enrolled programme information could not be loaded.");
  }
  return { db, userId: access.userId, name: access.displayName, enrollment, enrollments };
});

export type StudentContext = Awaited<ReturnType<typeof studentContext>>;

export type Entry = { id: string; title: string; when: string; week: number | null; assignment: string | null; status: "pending" | "submitted" | "reviewed" | "completed" };

export const notifications = cache(async ({ db, enrollment }: StudentContext) => {
  await db.rpc("ssg_deliver_campaigns", { enrollment: enrollment.id }).abortSignal(signal());
  const [recent, unread] = await Promise.all([
    db.from("student_notifications").select("id,kind,title,body,assignment_id,read_at,created_at,cta,floating").eq("enrollment_id", enrollment.id).order("created_at", { ascending: false }).limit(8).abortSignal(signal()),
    db.from("student_notifications").select("id", { count: "exact", head: true }).eq("enrollment_id", enrollment.id).is("read_at", null).abortSignal(signal()),
  ]);
  check(recent.error ?? unread.error);
  return { items: recent.data ?? [], unread: unread.count ?? 0 };
});

const programmeWork = cache(async ({ db, enrollment }: StudentContext) => {
  const scope = { batch_id: enrollment.batch_id, domain_id: enrollment.domain_id };
  const [modules, tasks, submissions, attempts] = await Promise.all([
    db.from("weekly_modules").select("id,week_number,required").match(scope).order("week_number").abortSignal(signal()),
    db.from("assignments").select("id,module_id,title,required,due_at").match(scope).order("id").abortSignal(signal()),
    db.from("submission_summaries").select("assignment_id,status,submitted_at").eq("enrollment_id", enrollment.id).order("id").abortSignal(signal()),
    db.from("submissions").select("assignment_id,attempt,status").eq("enrollment_id", enrollment.id).neq("status", "draft").order("attempt").abortSignal(signal()),
  ]);
  check(modules.error ?? tasks.error ?? submissions.error ?? attempts.error);
  const summaries = new Map((submissions.data ?? []).map((item) => [item.assignment_id, item]));
  const weekById = new Map((modules.data ?? []).map((item) => [item.id, item.week_number]));
  const required = (modules.data ?? []).filter((item) => item.required);
  const latest = new Map((attempts.data ?? []).map((item) => [item.assignment_id, item.status]));
  const countCompletedWeeks = (completed: (id: string) => boolean) => required.filter((item) => {
    const assignments = (tasks.data ?? []).filter((task) => task.module_id === item.id && task.required);
    return assignments.length > 0 && assignments.every((task) => completed(task.id));
  }).length;
  const submitted = countCompletedWeeks((id) => Boolean(summaries.get(id)?.submitted_at));
  const assessed = countCompletedWeeks((id) => summaries.get(id)?.status === "assessed");
  const approved = countCompletedWeeks((id) => latest.get(id) === "approved");
  return { tasks: tasks.data ?? [], summaries, latest, weekById, required: required.length, submitted, assessed, approved };
});

export async function studentTimeline(context: StudentContext, start: string, end?: string) {
  const { db, enrollment } = context;
  let query = db.from("schedule_events").select("id,title,starts_at,completed_at,assignment_id,week_number")
    .eq("batch_id", enrollment.batch_id).eq("domain_id", enrollment.domain_id).gte("starts_at", start);
  if (end) query = query.lt("starts_at", end);
  const [work, events] = await Promise.all([programmeWork(context), query.order("starts_at").limit(end ? 500 : 32).abortSignal(signal())]);
  check(events.error);
  const state = (assignment: string | null): Entry["status"] => {
    const summary = assignment ? work.summaries.get(assignment) : null;
    const latest = assignment ? work.latest.get(assignment) : null;
    if (latest === "approved" || (!latest && summary?.status === "assessed")) return "completed";
    if (latest === "reviewed") return "reviewed";
    return summary?.submitted_at && summary.status !== "draft" ? "submitted" : "pending";
  };
  const taskById = new Map(work.tasks.map((task) => [task.id, task]));
  const records: Entry[] = (events.data ?? []).map((event) => ({
    id: event.id, title: event.title, when: event.starts_at,
    week: event.week_number ?? work.weekById.get(taskById.get(event.assignment_id)?.module_id ?? "") ?? null,
    assignment: event.assignment_id, status: event.assignment_id ? state(event.assignment_id) : event.completed_at ? "completed" : "pending",
  }));
  const dedup = new Set(records.map((entry) => entry.assignment + ":" + Date.parse(entry.when)));
  const startMs = Date.parse(start);
  const endMs = end ? Date.parse(end) : Infinity;
  for (const task of work.tasks) {
    const when = task.due_at;
    if (!when) continue;
    const timestamp = Date.parse(when);
    if (timestamp < startMs || timestamp >= endMs || dedup.has(task.id + ":" + timestamp)) continue;
    records.push({ id: task.id, title: task.title, when, week: work.weekById.get(task.module_id) ?? null, assignment: task.id, status: state(task.id) });
  }
  return { entries: records.sort((a, b) => Date.parse(a.when) - Date.parse(b.when) || a.title.localeCompare(b.title)), required: work.required, submitted: work.submitted, assessed: work.assessed, approved: work.approved };
}

export const studentToday = cache(async (context: StudentContext, start: string) => {
  const { enrollment, db } = context;
  const [timeline, application, announcements, documents] = await Promise.all([
    studentTimeline(context, start),
    enrollment.application_id ? db.from("applications").select("status").eq("id", enrollment.application_id).abortSignal(signal()).maybeSingle() : null,
    db.from("announcements").select("id,title,body").or("batch_id.is.null,batch_id.eq." + enrollment.batch_id).order("starts_at", { ascending: false }).limit(3).abortSignal(signal()),
    db.from("issued_documents").select("id,document_type,student_storage_path").eq("enrollment_id", enrollment.id).order("issued_on", { ascending: false }).abortSignal(signal()),
  ]);
  check(application?.error ?? announcements.error ?? documents.error);
  const offers = (documents.data ?? []).filter((document) => isOffer(document.document_type));
  return { ...timeline, entries: timeline.entries.slice(0, 12), application: application?.data?.status, notices: announcements.data ?? [], offer: offers.find((offer) => offer.student_storage_path) ?? offers[0] };
});

export function isOffer(type: string) {
  return /^(?:internship[\s_-]+)?offer[\s_-]+letter$/i.test(type.trim());
}

