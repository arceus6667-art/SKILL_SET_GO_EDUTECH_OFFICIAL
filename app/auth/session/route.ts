import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  accountAccess,
  authCookie,
  flowCookie,
  recoveryCookie,
} from "@/lib/auth";
import { siteUrl } from "@/lib/site-config";
import { sessionDb } from "@/lib/supabase/server";
import { courseReturn, courseReturnCookie } from "@/lib/course-model";
import { courseRegistration } from "@/lib/course-registration";

const destinations = {
  student: "/student",
  password: "/auth/password",
  admin: "/admin",
  reviewer: "/staff/review",
  mfa: "/staff/mfa",
  new: "/register",
  pending: "/auth/status?state=pending",
  suspended: "/auth/status?state=suspended",
};

export async function POST(request: NextRequest) {
  const reply = (body: object, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  if (
    ![request.nextUrl.origin, new URL(siteUrl).origin].includes(
      request.headers.get("origin") ?? "",
    )
  )
    return reply({ error: "Sign-in request could not be verified." }, 403);
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object")
    return reply({ error: "Invalid sign-in request." }, 400);
  if (input.error)
    return reply(
      {
        error:
          "The sign-in provider could not complete this request. Please try again.",
      },
      400,
    );
  const db = await sessionDb(true);
  if (!db)
    return reply({ error: "Authentication is temporarily unavailable." }, 503);
  const jar = await cookies();

  if (
    ["invite", "recovery"].includes(input.type) &&
    typeof input.access_token === "string" &&
    input.access_token.length <= 8192 &&
    typeof input.refresh_token === "string" &&
    input.refresh_token.length <= 2048
  ) {
    const result = await db.auth.setSession({
      access_token: input.access_token,
      refresh_token: input.refresh_token,
    });
    const verified = await db.auth.getUser();
    if (
      result.error ||
      verified.error ||
      !verified.data.user?.email_confirmed_at
    )
      return reply(
        { error: "This activation or recovery link is invalid or expired." },
        400,
      );
    jar.set(recoveryCookie, verified.data.user.id, authCookie);
    return reply({ destination: "/auth/recovery?reset=1" });
  }

  if (typeof input.token === "string" && /^[\w-]{20,256}$/.test(input.token)) {
    const type =
      input.type === "recovery" || input.type === "invite"
        ? input.type
        : input.type === "email" || input.type === "magiclink"
          ? "email"
          : null;
    if (!type)
      return reply({ error: "This sign-in link is invalid or expired." }, 400);
    const result = await db.auth.verifyOtp({ token_hash: input.token, type });
    if (result.error || !result.data.user?.email_confirmed_at)
      return reply({ error: "This sign-in link is invalid or expired." }, 400);
    if (type === "recovery" || type === "invite") {
      jar.set(recoveryCookie, result.data.user.id, authCookie);
      return reply({ destination: "/auth/recovery?reset=1" });
    }
  } else if (
    typeof input.code === "string" &&
    /^[\w-]{10,256}$/.test(input.code) &&
    !input.recovery
  ) {
    const result = await db.auth.exchangeCodeForSession(input.code);
    if (result.error)
      return reply(
        {
          error:
            "This sign-in session is invalid or expired. Start sign-in again.",
        },
        400,
      );
  } else if (input.code || input.token || input.recovery) {
    return reply(
      {
        error:
          "This recovery or sign-in link is invalid or expired. Request a new link.",
      },
      400,
    );
  }

  const access = await accountAccess(true);
  if (access.status === "password")
    return reply({ destination: "/auth/password" });
  const returnTo = courseReturn(jar.get(courseReturnCookie)?.value);
  if (returnTo && jar.get(flowCookie)?.value !== "staff") {
    if (["admin", "reviewer", "mfa"].includes(access.status)) {
      jar.delete(courseReturnCookie);
      jar.delete(flowCookie);
      return reply({
        destination:
          destinations[access.status as "admin" | "reviewer" | "mfa"],
      });
    }
    const enrolled = await db.rpc("ssg_course_action", {
      p_action: "enroll",
      p_data: {},
    });
    if (enrolled.error)
      return reply(
        {
          error:
            "Course sign-in could not be verified. Continue with Google from Courses and try again.",
        },
        403,
      );
    jar.delete(courseReturnCookie);
    jar.delete(flowCookie);
    const registration = await db.rpc("ssg_course_registration", {
      p_action: "state",
      p_data: {},
    });
    return reply({
      destination:
        !registration.error && registration.data?.completed
          ? returnTo + "?tab=home"
          : courseRegistration,
    });
  }
  jar.delete(courseReturnCookie);
  if (
    jar.get(flowCookie)?.value !== "staff" &&
    ![
      "admin",
      "reviewer",
      "mfa",
      "suspended",
      "signed-out",
      "unavailable",
    ].includes(access.status)
  ) {
    let course = await db.rpc("ssg_course_registration", {
      p_action: "state",
      p_data: {},
    });
    if (
      (course.error || !course.data?.enrollment_id) &&
      (access.status === "new" || access.status === "pending")
    ) {
      const enrolled = await db.rpc("ssg_course_action", {
        p_action: "enroll",
        p_data: {},
      });
      if (!enrolled.error && enrolled.data?.id) {
        course = await db.rpc("ssg_course_registration", {
          p_action: "state",
          p_data: {},
        });
      }
    }
    if (!course.error && course.data?.enrollment_id) {
      jar.delete(flowCookie);
      return reply({
        destination: course.data.completed
          ? "/courses/power-bi-applied-analytics/portal?tab=home"
          : courseRegistration,
      });
    }
  }
  if (access.status === "unavailable")
    return reply(
      { error: "We couldn't check account access. Please try again." },
      503,
    );
  if (access.status === "signed-out")
    return reply(
      { error: "Your session is inactive. Please sign in again." },
      401,
    );
  const staff = jar.get(flowCookie)?.value === "staff";
  if (access.status !== "mfa") jar.delete(flowCookie);
  if (staff && ["new", "student", "pending"].includes(access.status))
    return reply({ destination: "/auth/status?state=staff" });
  return reply({ destination: destinations[access.status] });
}
