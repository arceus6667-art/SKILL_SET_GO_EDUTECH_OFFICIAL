import "server-only";
import { gateway, sessionDb } from "@/lib/supabase/server";

export const flowCookie = "ssg-auth-flow";
export const recoveryCookie = "ssg-password-recovery";
export const authCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 900,
};
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const studentIdPattern = /^[A-Z0-9-]{4,32}$/i;

export async function accountAccess(mutable = false) {
  const db = await sessionDb(mutable);
  if (!db) return { status: "unavailable" } as const;
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (!user?.email_confirmed_at)
    return {
      status:
        error && ![400, 401, 403].includes(error.status ?? 400)
          ? "unavailable"
          : "signed-out",
    } as const;
  const [profile, assignments, enrollments] = await Promise.all([
    db
      .from("profiles")
      .select("status,must_change_password")
      .eq("id", user.id)
      .maybeSingle(),
    db.from("user_roles").select("role").eq("user_id", user.id),
    db
      .from("enrollments")
      .select("status")
      .eq("user_id", user.id)
      .in("status", ["active", "completed"])
      .limit(1),
  ]);
  if (profile.error || assignments.error || enrollments.error)
    return { status: "unavailable" } as const;
  if (profile.data?.status === "suspended")
    return { status: "suspended" } as const;
  if (profile.data?.must_change_password)
    return { status: "password" } as const;
  const roles = new Set(assignments.data.map(({ role }) => role));
  if (profile.data?.status === "active") {
    if (
      roles.has("super_admin") ||
      roles.has("administrator") ||
      roles.has("reviewer")
    ) {
      const assurance = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error) return { status: "unavailable" } as const;
      if (assurance.data.currentLevel !== "aal2")
        return { status: "mfa" } as const;
      return {
        status:
          roles.has("super_admin") || roles.has("administrator")
            ? "admin"
            : "reviewer",
      } as const;
    }
    if (roles.has("student") && enrollments.data.length)
      return { status: "student" } as const;
  }
  if (profile.data) return { status: "pending" } as const;
  const application = await gateway("status", { user_id: user.id });
  if (application.status === "pending") return { status: "pending" } as const;
  if (application.status !== "none") return { status: "unavailable" } as const;
  return { status: "new" } as const;
}
