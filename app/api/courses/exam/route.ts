import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { courseSession } from "@/lib/course-data";
import { coursePortal } from "@/lib/course-model";
import { verifyExamFile } from "@/lib/exam-server";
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
    return reply({ error: "Request could not be verified." }, 403);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object")
    return reply({ error: "Invalid request." }, 400);
  const { db, user } = await courseSession(true);
  if (!db || !user?.email_confirmed_at)
    return reply({ error: "Sign in with Google again." }, 401);
  if (body.action === "finish_upload") {
    const ticket = await db.rpc("ssg_exam", {
      p_action: "upload_status",
      p_data: { attempt_id: body.attempt_id, id: body.ticket },
    });
    if (ticket.error)
      return reply({ error: "Upload not found for this attempt." }, 404);
    try {
      await verifyExamFile(db, {
        upload_id: body.ticket,
        object_path: ticket.data.object_path,
      });
      revalidatePath(coursePortal);
      return reply({ ok: true });
    } catch (error) {
      return reply(
        {
          error:
            error instanceof Error
              ? error.message
              : "File verification failed.",
        },
        400,
      );
    }
  }
  if (
    ![
      "state",
      "start",
      "answer",
      "observation",
      "submit",
      "prepare_upload",
    ].includes(body.action)
  )
    return reply({ error: "Unknown assessment action." }, 400);
  const data = {
    attempt_id: body.attempt_id,
    position: body.position,
    answer: body.answer,
    revision: body.revision,
    observation: body.observation,
    file_name: body.file_name,
    byte_size: body.byte_size,
  };
  const result = await db.rpc("ssg_exam", {
    p_action: body.action,
    p_data: data,
  });
  if (result.error)
    return reply(
      {
        error:
          result.error.code === "P0001"
            ? result.error.message
            : "The assessment request could not be saved. Refresh and retry.",
      },
      400,
    );
  if (body.action === "prepare_upload") {
    const signed = await db.storage
      .from("course-exam-operations")
      .createSignedUploadUrl(result.data.object_path, { upsert: false });
    if (signed.error || !signed.data)
      return reply(
        { error: "Private assessment storage is unavailable." },
        503,
      );
    return reply({ ticket: result.data.id, url: signed.data.signedUrl });
  }
  revalidatePath(coursePortal);
  return reply(result.data);
}
