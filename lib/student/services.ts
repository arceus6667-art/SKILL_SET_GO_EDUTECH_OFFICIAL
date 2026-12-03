import "server-only";
import type { StudentContext } from "@/lib/student/data";
import type { CredentialKind, DocumentRecord, ProfileFields, Progress } from "@/lib/student/service-format";

export type Entitlement = { id: string; document_type: CredentialKind; source: string; status: string; payment_id: string | null; granted_at: string };
export type Payment = { id: string; amount_minor: number; currency: string; status: string; created_at: string };
export type ProfileRecord = Omit<ProfileFields, "phone" | "city" | "linkedin" | "github"> & { phone: string | null; city: string | null; linkedin: string | null; github: string | null; email: string; studentId: string | null; startDate: string | null; version: number };

type BasicResult = { status: string; reference?: string; version?: number };
type CertificationResult = { status: string; email: string; progress: Progress; documents: DocumentRecord[]; payments: Payment[] };
const timeout = () => AbortSignal.timeout(10000);

export async function studentService<T extends { status: string } = BasicResult>(context: StudentContext, action: string, data: Record<string, unknown> = {}): Promise<T | { status: "unavailable" }> {
  const result = await context.db.rpc("ssg_student_services", { p_enrollment: context.enrollment.id, p_action: action, p_data: data }).abortSignal(timeout());
  return result.error || !result.data ? { status: "unavailable" } : result.data as T;
}

export async function certificationData(context: StudentContext) {
  const [snapshot, entitlements] = await Promise.all([
    studentService<CertificationResult>(context, "certification"),
    context.db.from("document_entitlements").select("id,document_type,source,status,payment_id,granted_at").eq("enrollment_id", context.enrollment.id).order("granted_at").abortSignal(timeout()),
  ]);
  if (snapshot.status !== "ok" || !("documents" in snapshot) || entitlements.error) throw new Error("Certification records could not be loaded.");
  return { ...snapshot, entitlements: (entitlements.data ?? []) as Entitlement[] };
}

export async function profileData(context: StudentContext) {
  const snapshot = await studentService<ProfileRecord & BasicResult>(context, "profile_read");
  if (snapshot.status !== "ok" || !("email" in snapshot)) throw new Error("Your profile could not be loaded.");
  return snapshot;
}

export async function supportData(context: StudentContext, page: number) {
  const pageSize = 15;
  const start = (page - 1) * pageSize;
  const tickets = await context.db.from("support_tickets").select("id,reference,subject,message,status,student_category,created_at,updated_at", { count: "exact" }).eq("enrollment_id", context.enrollment.id).order("updated_at", { ascending: false }).order("id").range(start, start + pageSize - 1).abortSignal(timeout());
  if (tickets.error) throw new Error("Support tickets could not be loaded.");
  if (!tickets.data?.length) return { tickets: [], pages: Math.max(1, Math.ceil((tickets.count ?? 0) / pageSize)) };
  const ids = tickets.data.map((ticket) => ticket.id);
  const replies = await context.db.from("support_messages").select("id,ticket_id,author_role,body,created_at").in("ticket_id", ids).order("created_at").order("id").abortSignal(timeout());
  if (replies.error) throw new Error("Support replies could not be loaded.");
  return {
    tickets: tickets.data.map((ticket) => ({ ...ticket, replies: (replies.data ?? []).filter((reply) => reply.ticket_id === ticket.id) })),
    pages: Math.max(1, Math.ceil((tickets.count ?? 0) / pageSize)),
  };
}
