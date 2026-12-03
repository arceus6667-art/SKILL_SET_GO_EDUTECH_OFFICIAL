import { NextRequest, NextResponse } from "next/server";
import { studentContext } from "@/lib/student/data";
import { studentAssignmentAction } from "@/lib/student/learning";
import { describeUpload, maxUploadBytes } from "@/lib/student/learning-format";
import { uuidPattern } from "@/lib/student/routes";

const respond = (payload: object, status = 200) => NextResponse.json(payload, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: NextRequest) {
  const enrollment = request.nextUrl.searchParams.get("enrollment") ?? "";
  const assignment = request.nextUrl.searchParams.get("assignment") ?? "";
  if (request.headers.get("origin") !== request.nextUrl.origin) return respond({ status: "invalid" }, 403);
  if (!uuidPattern.test(enrollment) || !uuidPattern.test(assignment)) return respond({ status: "invalid" }, 400);
  const context = await studentContext(enrollment);

  if (request.headers.get("content-type")?.startsWith("application/json")) {
    const input = await request.json().catch(() => null);
    if (!input || !["abandon", "cleanup"].includes(input.action) || (input.action === "abandon" && (typeof input.file !== "string" || !uuidPattern.test(input.file)))) return respond({ status: "invalid" }, 400);
    const result = await studentAssignmentAction(context, assignment, input.action, { file: input.file });
    if (result.status !== "ok") return respond({ status: result.status }, 409);
    if (result.paths?.length) {
      const deleted = await context.db.storage.from("assignment-submissions").remove(result.paths);
      if (deleted.error) return respond({ status: "cleanup_pending" }, 202);
    }
    return respond({ status: "ok" });
  }

  const size = Number(request.headers.get("content-length"));
  if (size > maxUploadBytes + 24000) return respond({ status: "invalid_file" }, 413);
  const form = await request.formData().catch(() => null);
  const upload = form?.get("file");
  const resume = form?.get("resume");
  if (!(upload instanceof File) || upload.size < 1 || upload.size > maxUploadBytes || (resume !== null && resume !== undefined && (typeof resume !== "string" || !uuidPattern.test(resume)))) return respond({ status: "invalid_file" }, 400);
  const description = describeUpload(upload.name, new Uint8Array(await upload.arrayBuffer()));
  if (!description) return respond({ status: "invalid_file" }, 400);
  const reserved = await studentAssignmentAction(context, assignment, "reserve", { ...description, name: upload.name, size: upload.size, ...(resume ? { file: resume } : {}) });
  if (reserved.status !== "ok" || !reserved.path || !reserved.file) return respond({ status: reserved.status }, 409);

  const store = context.db.storage.from("assignment-submissions");
  const already = resume ? await store.exists(reserved.path) : null;
  if (!already?.data) {
    const stored = await store.upload(reserved.path, upload, { contentType: description.mime, upsert: false });
    if (stored.error) return respond({ status: "interrupted", file: reserved.file, attempt: reserved.attempt }, 503);
  }
  return respond({ status: "ok", file: reserved.file, attempt: reserved.attempt });
}
