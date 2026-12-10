import { coursePortal } from "./course-model.ts";
import { courseRegistration } from "./course-registration.ts";
export type NavigationState = {
  kind:
    | "public"
    | "loading"
    | "account"
    | "admin"
    | "reviewer"
    | "mfa"
    | "course"
    | "registration"
    | "student";
  key: string;
};
export function workspaceNavigation({
  id,
  roles,
  active,
  course,
  registered,
  internship,
  aal2,
}: {
  id: string;
  roles: string[];
  active: boolean;
  course: boolean;
  registered: boolean;
  internship: boolean;
  aal2: boolean;
}): NavigationState {
  if (
    active &&
    (roles.includes("administrator") ||
      roles.includes("super_admin") ||
      roles.includes("reviewer"))
  )
    return {
      kind: !aal2
        ? "mfa"
        : roles.includes("administrator") || roles.includes("super_admin")
          ? "admin"
          : "reviewer",
      key: id,
    };
  if (course) return { kind: registered ? "course" : "registration", key: id };
  if (active && roles.includes("student") && internship)
    return { kind: "student", key: id };
  return { kind: "account", key: id };
}
export function workspaceHome(state: NavigationState) {
  return state.kind === "admin"
    ? "/admin"
    : state.kind === "reviewer"
      ? "/staff/review"
      : state.kind === "mfa"
        ? "/staff/mfa"
        : state.kind === "course"
          ? coursePortal
          : state.kind === "registration"
            ? courseRegistration
            : state.kind === "student"
              ? "/student"
              : "/auth/status?state=pending";
}
export function authTransitionPath(path: string) {
  return path === "/auth/callback" || path === "/auth/recovery";
}
