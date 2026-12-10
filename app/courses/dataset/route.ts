import { NextRequest, NextResponse } from "next/server";
import { courseSession, getPowerBi } from "@/lib/course-data";
export async function GET(request: NextRequest) {
  const fail = (status: number) =>
    new NextResponse("This dataset is not available for your account.", {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const [{ db, user }, course] = await Promise.all([
    courseSession(),
    getPowerBi(),
  ]);
  if (!db || !user) return fail(401);
  if (!course) return fail(404);
  const { data, error } = await db
    .from("course_datasets")
    .select("classroom_path,original_path")
    .eq("course_id", course.id)
    .maybeSingle();
  if (error || !data) return fail(404);
  const original = request.nextUrl.searchParams.get("source") === "original";
  const signed = await db.storage
    .from("course-datasets")
    .createSignedUrl(original ? data.original_path : data.classroom_path, 60, {
      download: original
        ? "Employee_Management_Staff_Original.xlsx"
        : "Employee_Management_Classroom.xlsx",
    });
  if (signed.error || !signed.data) return fail(404);
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
