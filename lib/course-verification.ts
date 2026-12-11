import "server-only";
import { headers } from "next/headers";
import { createHmac } from "node:crypto";
import { publicDb } from "@/lib/supabase/server";
export async function verifyCourseCredential(value: string) {
  if (
    !/^SSG-PBI-/i.test(value) &&
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
  )
    return null;
  const db = publicDb(),
    secret = process.env.SSG_GATEWAY_SECRET;
  if (!db || !secret) return null;
  const request = await headers(),
    ip =
      request.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const { data, error } = await db.rpc("ssg_verify_course_credential", {
    p_secret: secret,
    p_bucket: createHmac("sha256", secret).update(ip).digest("hex"),
    p_value: value,
  });
  return error ? null : (data as { status: string; [key: string]: unknown });
}
