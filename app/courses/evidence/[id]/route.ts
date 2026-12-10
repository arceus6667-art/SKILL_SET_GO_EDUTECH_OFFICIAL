import { NextResponse } from "next/server";
import { courseSession } from "@/lib/course-data";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const fail = (status: number) =>
    new NextResponse("This file is unavailable for your account.", {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    return fail(404);
  const { db, user } = await courseSession();
  if (!db || !user) return fail(401);
  const { data, error } = await db
    .from("course_evidence")
    .select("object_path")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return fail(404);
  const signed = await db.storage
    .from("course-evidence")
    .createSignedUrl(data.object_path, 60, {
      download: "course-submission.pdf",
    });
  if (signed.error || !signed.data) return fail(404);
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
