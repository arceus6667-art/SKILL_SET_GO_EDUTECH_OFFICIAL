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
  let { data, error } = await db
    .from("course_submission_versions")
    .select("object_path,file_name")
    .eq("id", id)
    .maybeSingle();
  if (!data && !error) {
    const current = await db
      .from("course_evidence")
      .select("current_version_id")
      .eq("id", id)
      .maybeSingle();
    if (current.data?.current_version_id) {
      const version = await db
        .from("course_submission_versions")
        .select("object_path,file_name")
        .eq("id", current.data.current_version_id)
        .maybeSingle();
      data = version.data;
      error = version.error;
    }
  }
  if (error || !data) return fail(404);
  const signed = await db.storage
    .from("course-evidence")
    .createSignedUrl(data.object_path, 60, {
      download: data.file_name,
    });
  if (signed.error || !signed.data) return fail(404);
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
