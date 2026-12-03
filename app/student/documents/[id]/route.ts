import { NextResponse, type NextRequest } from "next/server";
import { isOffer, studentContext } from "@/lib/student/data";
import { uuidPattern } from "@/lib/student/routes";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const enrollment = request.nextUrl.searchParams.get("enrollment");
  const unavailable = (status = 404) => new NextResponse("This offer letter is unavailable.", { status, headers: { "Cache-Control": "private, no-store" } });
  if (!uuidPattern.test(id) || !enrollment || !uuidPattern.test(enrollment)) return unavailable();
  const { db } = await studentContext(enrollment);
  const record = await db.from("issued_documents").select("document_type,student_storage_path").eq("id", id).eq("enrollment_id", enrollment).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
  if (record.error) return unavailable(503);
  const item = record.data;
  if (!item?.student_storage_path || !isOffer(item.document_type)) return unavailable();
  const { data, error } = await db.storage.from("ssg-student-documents").download(item.student_storage_path);
  if (error || !data) return unavailable();
  return new NextResponse(data.stream(), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="skill-set-go-offer-letter.pdf"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
