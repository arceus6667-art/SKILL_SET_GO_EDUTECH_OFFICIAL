import "server-only";
import { gateway, sessionDb } from "@/lib/supabase/server";

export const flowCookie = "ssg-auth-flow";
export const recoveryCookie = "ssg-password-recovery";
export const authCookie = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 900 };
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const studentIdPattern = /^[A-Z0-9-]{4,32}$/i;

type StudentEnrollment = {
  id: string;
  application_id: string | null;
  batch_id: string;
  domain_id: string;
  status: "active" | "completed";
  domain: { title: string } | null;
  batch: { code: string } | null;
};

export async function accountAccess(mutable = false) {
  const db = await sessionDb(mutable);
  if (!db) return { status: "unavailable" } as const;
  const { data: { user }, error } = await db.auth.getUser();
  if (!user?.email_confirmed_at) return { status: error && ![400, 401, 403].includes(error.status ?? 400) ? "unavailable" : "signed-out" } as const;
  const [profile, assignments, enrollments] = await Promise.all([
    db.from("profiles").select("status,display_name").eq("id", user.id).abortSignal(AbortSignal.timeout(10000)).maybeSingle(),
    db.from("user_roles").select("role").eq("user_id", user.id).abortSignal(AbortSignal.timeout(10000)),
    db.from("enrollments").select("id,application_id,batch_id,domain_id,status,domain:internship_domains(title),batch:batches(code)").eq("user_id", user.id).in("status", ["active", "completed"]).order("created_at", { ascending: false }).order("id").abortSignal(AbortSignal.timeout(10000)).overrideTypes<StudentEnrollment[], { merge: false }>(),
  ]);
  if (profile.error || assignments.error || enrollments.error) return { status: "unavailable" } as const;
  if (profile.data?.status === "suspended") return { status: "suspended" } as const;
  const roles = new Set(assignments.data.map(({ role }) => role));
  if (profile.data?.status === "active") {
    const staffRole = ["super_admin", "administrator", "reviewer", "support_staff"].find((role) => roles.has(role));
    if (staffRole) {
      const assurance = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error) return { status: "unavailable" } as const;
      if (assurance.data.currentLevel !== "aal2") return { status: "mfa" } as const;
      return { status: "admin", staffRole, email: user.email ?? "" } as const;
    }
    if (roles.has("student") && enrollments.data.length) {
      if (!enrollments.data.some((item) => item.domain && item.batch)) return { status: "unavailable" } as const;
      return { status: "student", userId: user.id, displayName: profile.data.display_name, enrollments: enrollments.data } as const;
    }
  }
  if (profile.data) return { status: "pending" } as const;
  const application = await gateway("status", { user_id: user.id });
  if (application.status === "pending") return { status: "pending" } as const;
  if (application.status !== "none") return { status: "unavailable" } as const;
  return { status: "new" } as const;
}
