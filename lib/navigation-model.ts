import { coursePortal } from "./course-model.ts";
import { courseRegistration } from "./course-registration.ts";
export type NavigationState = {
  kind:
    | "password"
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
  internship?: boolean;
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
  if (course)
    return {
      kind: registered ? "course" : "registration",
      key: id,
      ...(internship ? { internship: true } : {}),
    };
  if (active && roles.includes("student") && internship)
    return { kind: "student", key: id };
  return { kind: "account", key: id };
}
export function workspaceHome(state: NavigationState) {
  return state.kind === "password"
    ? "/auth/password"
    : state.kind === "admin"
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

export function courseWorkspacePath(path: string) {
  return path === coursePortal || path === courseRegistration;
}

// Navigation only: each workspace/resource still enforces its own authorization.
export function workspaceRedirect(state: NavigationState, path: string) {
  if (
    state.kind === "public" ||
    state.kind === "loading" ||
    authTransitionPath(path) ||
    path === "/auth/session"
  )
    return null;
  if (state.kind === "password")
    return path === "/auth/password" ? null : "/auth/password";
  const policy = [
    "/privacy-policy",
    "/refund-policy",
    "/terms-and-conditions",
  ].includes(path);
  if (state.kind === "course" || state.kind === "registration") {
    if (
      state.internship &&
      (path === "/student" || path.startsWith("/student/"))
    )
      return null;
    const resource =
      path === "/courses/dataset" ||
      path.startsWith("/courses/evidence/") ||
      path.startsWith("/courses/exam-file/") ||
      path.startsWith("/courses/store-letter/") ||
      path === coursePortal.replace("/portal", "/certificate");
    if (resource || path === courseRegistration) return null;
    if (state.kind === "registration" && policy) return null;
    return path === workspaceHome(state) ? null : workspaceHome(state);
  }
  const publicPage =
    path === "/" ||
    path === "/courses" ||
    path === "/login" ||
    path === "/staff/login" ||
    path === "/register" ||
    path === "/internships" ||
    path.startsWith("/internships/") ||
    path === "/verify" ||
    path.startsWith("/verify/");
  return publicPage ? workspaceHome(state) : null;
}
