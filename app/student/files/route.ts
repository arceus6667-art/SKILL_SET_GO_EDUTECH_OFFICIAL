import { NextRequest, NextResponse } from "next/server";
import { studentContext } from "@/lib/student/data";
import { learningResources } from "@/lib/student/learning";
import { uuidPattern } from "@/lib/student/routes";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const enrollment = q.get("enrollment");
  const id = q.get("id");
  const fail = () => new NextResponse("This file is unavailable.", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!enrollment || !id || !uuidPattern.test(enrollment) || !uuidPattern.test(id)) return fail();
  const context = await studentContext(enrollment);
  let bucket: string;
  let path: string;
  let download: string | boolean;
  if (q.get("kind") === "submission") {
    const entry = await context.db.from("submission_files").select("object_path,original_name,submissions!inner(enrollment_id)").eq("id", id).eq("submissions.enrollment_id", enrollment).is("abandoned_at", null).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
    if (entry.error || !entry.data) return fail();
    bucket = "assignment-submissions";
    path = entry.data.object_path;
    download = entry.data.original_name;
  } else {
    const resource = (await learningResources(context)).find((item) => item.id === id);
    if (!resource?.storage_path) return fail();
    bucket = "learning-resources";
    path = resource.storage_path;
    download = resource.action === "download";
  }
  const { data, error } = await context.db.storage.from(bucket).createSignedUrl(path, 60, { download });
  if (error || !data) return fail();
  return NextResponse.redirect(data.signedUrl, { status: 303, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}
