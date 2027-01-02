import { NextRequest, NextResponse } from "next/server";
import { courseSession } from "@/lib/course-data";
import {
  normalizeLinkedinInput,
  normalizePhoneInput,
  registrationDetails,
  registrationErrors,
} from "@/lib/course-registration";
import { siteUrl } from "@/lib/site-config";
export async function POST(request: NextRequest) {
  const reply = (body: object, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (
    ![request.nextUrl.origin, new URL(siteUrl).origin].includes(
      request.headers.get("origin") ?? "",
    )
  )
    return reply(
      { error: "The registration request could not be verified." },
      403,
    );
  const input = await request.json().catch(() => null);
  const normalizedInput =
    input && typeof input === "object"
      ? {
          ...input,
          phone: normalizePhoneInput(input.phone),
          linkedin: normalizeLinkedinInput(input.linkedin),
        }
      : null;
  const details =
    normalizedInput && JSON.stringify(normalizedInput).length <= 12000
      ? registrationDetails(normalizedInput)
      : null;
  if (
    !details ||
    input.accepted !== true ||
    input.name_confirmed !== true ||
    !Array.isArray(input.policy_ids) ||
    input.policy_ids.length !== 3
  )
    return reply(
      {
        error: !details
          ? Object.values(registrationErrors(normalizedInput ?? {})).join(" ") ||
            "Complete the required registration details."
          : "Confirm your official certificate name and accept the listed policy versions before continuing.",
      },
      400,
    );
  const { db, user } = await courseSession(true);
  if (!db || !user?.email_confirmed_at)
    return reply(
      { error: "Continue with Google to complete registration." },
      401,
    );
  const saved = await db.rpc("ssg_course_registration", {
    p_action: "complete",
    p_data: {
      ...details,
      name_confirmed: true,
      accepted: true,
      policy_ids: input.policy_ids,
    },
  });
  if (saved.error) {
    const state = await db.rpc("ssg_course_registration", {
      p_action: "state",
      p_data: {},
    });
    return reply(
      {
        error: saved.error.message,
        ...(saved.error.message.startsWith("Policy versions changed")
          ? { policies: state.data?.policies }
          : {}),
      },
      400,
    );
  }
  return reply({ ok: true });
}
