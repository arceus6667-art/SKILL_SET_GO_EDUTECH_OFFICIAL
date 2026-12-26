import { after, NextRequest, NextResponse } from "next/server";
import { deliverCompletionEmails } from "@/lib/course-email-worker";
import { revalidatePath } from "next/cache";
import { courseSession } from "@/lib/course-data";
import { coursePortal } from "@/lib/course-model";
import { courseFileType, validFileHeader } from "@/lib/course-files";
import { validIssuerUrl } from "@/lib/course-tasks";
import { siteUrl } from "@/lib/site-config";
export async function POST(request: NextRequest) {
  const reply = (body: object, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (
    ![request.nextUrl.origin, new URL(siteUrl).origin].includes(
      request.headers.get("origin") ?? "",
    )
  )
    return reply({ error: "Upload request could not be verified." }, 403);
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object")
    return reply({ error: "Invalid upload request." }, 400);
  const { db, user } = await courseSession(true);
  if (!db || !user?.email_confirmed_at)
    return reply({ error: "Sign in with Google to upload." }, 401);
  if (input.action === "prepare") {
    const slot = String(input.slot ?? ""),
      name = String(input.file_name ?? ""),
      size = Number(input.byte_size),
      mime = courseFileType(slot, name, size);
    if (!mime)
      return reply(
        {
          error:
            "Certificates: PDF, PNG or JPEG up to 10 MB. Assignments: separate .pbix files up to 50 MB.",
        },
        400,
      );
    const issuer_url = String(input.issuer_url ?? "").trim();
    if (!validIssuerUrl(issuer_url))
      return reply({ error: "Use an HTTPS issuer verification URL." }, 400);
    const finding1 = String(input.finding_1 ?? "").trim(),
      finding2 = String(input.finding_2 ?? "").trim();
    if (
      slot === "practical_3" &&
      [finding1, finding2].some((f) => f.length < 10 || f.length > 3900)
    )
      return reply(
        {
          error:
            "Provide two separate findings of at least 10 characters each.",
        },
        400,
      );
    const details = {
      slot,
      file_name: name,
      byte_size: size,
      mime_type: mime,
      issuer_url,
      certificate_id: String(input.certificate_id ?? "").trim(),
      dax_query: String(input.dax_query ?? ""),
      validation_note: String(input.validation_note ?? ""),
      findings: slot === "practical_3" ? `1. ${finding1}\n2. ${finding2}` : "",
    };
    const reserved = await db.rpc("ssg_course_action", {
      p_action: "prepare_upload",
      p_data: details,
    });
    if (reserved.error)
      return reply(
        {
          error: reserved.error.message.startsWith("Too many")
            ? "Too many unfinished uploads. Try again in 30 minutes."
            : "Check the required task fields. Only new or returned work can be submitted.",
        },
        400,
      );
    const signed = await db.storage
      .from("course-evidence")
      .createSignedUploadUrl(reserved.data.object_path, { upsert: false });
    if (signed.error || !signed.data)
      return reply(
        { error: "Private storage is unavailable. Try again." },
        503,
      );
    return reply({
      ticket: reserved.data.id,
      url: signed.data.signedUrl,
      mime_type: mime,
    });
  }
  if (
    input.action !== "finish" ||
    !process.env.SSG_GATEWAY_SECRET ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
      String(input.ticket ?? ""),
    )
  )
    return reply({ error: "Invalid upload finalization." }, 400);
  const ticket = await db.rpc("ssg_course_action", {
    p_action: "upload_status",
    p_data: { id: input.ticket },
  });
  if (ticket.error)
    return reply({ error: "Upload was not found for your account." }, 404);
  const signed = await db.storage
    .from("course-evidence")
    .createSignedUrl(ticket.data.object_path, 60);
  if (signed.error || !signed.data)
    return reply(
      { error: "The file has not reached private storage. Retry the upload." },
      400,
    );
  try {
    const response = await fetch(signed.data.signedUrl, {
      headers: { Range: "bytes=0-15" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const reader = response.body?.getReader();
    if (!response.ok || !reader) throw Error("File unavailable");
    const parts: number[] = [];
    while (parts.length < 16) {
      const chunk = await reader.read();
      if (chunk.done) break;
      parts.push(...chunk.value.slice(0, 16 - parts.length));
    }
    await reader.cancel();
    if (!validFileHeader(ticket.data.mime_type, new Uint8Array(parts)))
      return reply(
        {
          error:
            "This file does not match its format. Export a standard PDF, image or unencrypted Power BI .pbix and upload again.",
        },
        400,
      );
  } catch {
    return reply(
      {
        error:
          "File verification could not finish. Check your connection and retry.",
      },
      503,
    );
  }
  const result = await db.rpc("ssg_course_finish", {
    p_ticket: input.ticket,
    p_secret: process.env.SSG_GATEWAY_SECRET,
  });
  if (result.error)
    return reply(
      {
        error:
          "This upload expired or the task changed. Refresh before submitting again.",
      },
      409,
    );
  after(async () => { await deliverCompletionEmails(); });
  revalidatePath(coursePortal);
  revalidatePath("/admin/courses");
  return reply({
    ok: true,
    version: result.data.version,
    status: result.data.status,
    approval_method: result.data.approval_method,
  });
}
