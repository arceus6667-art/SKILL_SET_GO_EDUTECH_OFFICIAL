import { NextResponse } from "next/server";
import { courseSession } from "@/lib/course-data";
export const dynamic = "force-dynamic";
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const { db, user } = await courseSession(true);
  if (!db || !user?.email_confirmed_at) return NextResponse.json({ error: "Sign in with Google again." }, { status: 401, headers });
  const { data, error } = await db.rpc("ssg_course_academic_status");
  if (error) return NextResponse.json({ error: "Course results are unavailable." }, { status: 403, headers });
  return NextResponse.json(data, { headers });
}
