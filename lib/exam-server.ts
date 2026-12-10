import "server-only";
import { sessionDb } from "@/lib/supabase/server";
import { validFileHeader } from "@/lib/course-files";
import type { ExamState } from "@/lib/exam-model";
export async function getExamState() {
  const db = await sessionDb();
  if (!db) return null;
  const { data, error } = await db.rpc("ssg_exam", {
    p_action: "state",
    p_data: {},
  });
  return error ? null : (data as ExamState);
}
export async function verifyExamFile(
  db: NonNullable<Awaited<ReturnType<typeof sessionDb>>>,
  ticket: { upload_id: string; object_path: string },
) {
  if (!process.env.SSG_GATEWAY_SECRET)
    throw Error("Assessment file verification is not configured.");
  const signed = await db.storage
    .from("course-exam-operations")
    .createSignedUrl(ticket.object_path, 60);
  if (signed.error || !signed.data)
    throw Error("The assessment file is unavailable.");
  const response = await fetch(signed.data.signedUrl, {
    headers: { Range: "bytes=0-15" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const reader = response.body?.getReader();
  if (!response.ok || !reader) throw Error("The file could not be checked.");
  const bytes: number[] = [];
  while (bytes.length < 16) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes.push(...chunk.value.slice(0, 16 - bytes.length));
  }
  await reader.cancel();
  if (!validFileHeader("application/octet-stream", new Uint8Array(bytes)))
    throw Error("The uploaded file is not a standard .pbix container.");
  const { error } = await db.rpc("ssg_exam_verify_upload", {
    p_ticket: ticket.upload_id,
    p_secret: process.env.SSG_GATEWAY_SECRET,
  });
  if (error)
    throw Error("The file did not complete within the assessment session.");
}
