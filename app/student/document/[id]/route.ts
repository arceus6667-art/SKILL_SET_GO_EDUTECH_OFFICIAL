import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { internshipAction } from "@/lib/internship-server";
import { sessionDb } from "@/lib/supabase/server";
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params,
      enrollment = request.nextUrl.searchParams.get("enrollment");
    const result = await internshipAction("document", { id, enrollment });
    const record = result?.document;
    if (result?.status !== "ok" || record.status !== "valid")
      return new NextResponse("No active document is available.", {
        status: 404,
      });
    const db = await sessionDb(),
      file = await db!.storage
        .from(
          record.internship_application_id
            ? "internship-documents"
            : "ssg-student-documents",
        )
        .download(record.student_storage_path);
    if (file.error) throw Error("Unavailable");
    const bytes = Buffer.from(await file.data.arrayBuffer());
    if (
      record.internship_application_id &&
      createHash("sha256").update(bytes).digest("hex") !==
        record.internship_pdf_sha256
    )
      throw Error("Document integrity check failed");
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${record.document_number}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(
      "Sign in with the document owner account, or contact staff if the download needs review.",
      { status: 403 },
    );
  }
}
