import { NextResponse } from "next/server";
import { courseSession } from "@/lib/course-data";
import {
  createCourseCertificate,
  type CourseCredential,
} from "@/lib/certificate-pdf";
import { siteUrl } from "@/lib/site-config";
export const runtime = "nodejs";
export async function GET() {
  const { db, user } = await courseSession();
  if (!db || !user)
    return new NextResponse("Sign in to download your certificate.", {
      status: 401,
    });
  const { data, error } = await db.rpc("ssg_course_credential", {
    p_issue: false,
  });
  if (error || !data || data.status !== "valid")
    return new NextResponse("No active completion certificate is available.", {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  try {
    const pdf = await createCourseCertificate(
      data as CourseCredential,
      siteUrl,
    );
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${data.document_number}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(
      "The PDF could not be rendered. Contact staff; your issued record and official name are unchanged.",
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
