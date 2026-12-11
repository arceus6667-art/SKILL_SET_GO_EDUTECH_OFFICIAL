import { NextResponse } from "next/server";
import { courseSession } from "@/lib/course-data";
import { verifyExamFile } from "@/lib/exam-server";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const fail = () =>
      new NextResponse("Assessment file unavailable.", {
        status: 404,
        headers: { "Cache-Control": "private, no-store" },
      }),
    { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return fail();
  const { db, user } = await courseSession();
  if (!db || !user) return fail();
  const result = await db.rpc("ssg_exam_file", { p_attempt: id });
  if (result.error || !result.data) return fail();
  try {
    await verifyExamFile(db, result.data);
  } catch {
    return fail();
  }
  const signed = await db.storage
    .from("course-exam-operations")
    .createSignedUrl(result.data.object_path, 60, {
      download: result.data.file_name,
    });
  if (signed.error || !signed.data) return fail();
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
