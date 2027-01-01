import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { sessionDb } from "@/lib/supabase/server";
import {
  workspaceNavigation,
  type NavigationState,
} from "@/lib/navigation-model";
export const navigationSession = cache(
  async (mutable = false): Promise<NavigationState> => {
    const jar = await cookies();
    if (!jar.getAll().some((cookie) => cookie.name.startsWith("sb-")))
      return { kind: "public", key: "guest" };
    const db = await sessionDb(mutable);
    if (!db) return { kind: "loading", key: "unavailable" };
    return resolveNavigation(db);
  },
);

export async function resolveNavigation(
  db: NonNullable<Awaited<ReturnType<typeof sessionDb>>>,
): Promise<NavigationState> {
  try {
    const result = await db.auth.getUser();
    const user = result.data.user;
    if (!user)
      return result.error &&
        ![400, 401, 403].includes(result.error.status ?? 400)
        ? { kind: "loading", key: "unavailable" }
        : { kind: "public", key: "guest" };
    const [profile, roles, courses, enrollments] = await Promise.all([
      db
        .from("profiles")
        .select("status,must_change_password")
        .eq("id", user.id)
        .maybeSingle(),
      db.from("user_roles").select("role").eq("user_id", user.id),
      db.rpc("ssg_course_registration", { p_action: "state", p_data: {} }),
      db
        .from("enrollments")
        .select("id")
        .eq("user_id", user.id)
        .in("status", ["active", "completed"])
        .limit(1),
    ]);
    if (profile.error || roles.error || enrollments.error)
      return { kind: "account", key: user.id };
    if (profile.data?.must_change_password)
      return { kind: "password", key: user.id };
    const staff = roles.data.some((r) =>
      ["administrator", "super_admin", "reviewer"].includes(r.role),
    );
    const aal = staff
      ? await db.auth.mfa.getAuthenticatorAssuranceLevel()
      : null;
    return workspaceNavigation({
      id: user.id,
      roles: roles.data.map((r) => r.role),
      active: profile.data?.status === "active",
      course: !courses.error && Boolean(courses.data?.enrollment_id),
      registered: Boolean(courses.data?.completed),
      internship: enrollments.data.length > 0,
      aal2: aal?.data?.currentLevel === "aal2",
    });
  } catch {
    return { kind: "loading", key: "unavailable" };
  }
}
