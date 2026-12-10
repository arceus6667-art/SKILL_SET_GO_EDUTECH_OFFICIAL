import { NextRequest, NextResponse } from "next/server";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/site-config";
import { indiaSchedule } from "@/lib/exam-model";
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
    return reply({ error: "Invalid request origin." }, 403);
  if (!["admin", "reviewer"].includes((await accountAccess(true)).status))
    return reply({ error: "Verified staff access required." }, 403);
  const input = await request.json().catch(() => null);
  if (!input || JSON.stringify(input).length > 16000)
    return reply({ error: "Invalid request." }, 400);
  const db = await sessionDb(true);
  if (!db) return reply({ error: "Database unavailable." }, 503);
  try {
    if (input.action === "finish_letter") {
      const ticket = await db.rpc("ssg_course_store", {
        p_action: "letter_ticket",
        p_data: { id: input.id },
      });
      if (ticket.error || !ticket.data?.object_path)
        throw Error("Letter upload not found.");
      const signed = await db.storage
        .from("course-store-letters")
        .createSignedUrl(ticket.data.object_path, 60);
      if (!signed.data) throw Error("File unavailable.");
      const file = await fetch(signed.data.signedUrl, {
        headers: { Range: "bytes=0-4" },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      const reader = file.body?.getReader();
      if (!file.ok || !reader) throw Error("File could not be verified.");
      const chunk = await reader.read();
      await reader.cancel();
      if (new TextDecoder().decode(chunk.value?.slice(0, 5)) !== "%PDF-")
        throw Error("Upload a standard PDF letter.");
      const done = await db.rpc("ssg_store_finish_letter", {
        p_id: input.id,
        p_secret: process.env.SSG_GATEWAY_SECRET ?? "",
      });
      if (done.error) throw Error(done.error.message);
      return reply({ ok: true });
    }
    if (!["fulfill", "configure", "prepare_letter"].includes(input.action))
      throw Error("Unknown action.");
    if (input.action === "configure") {
      input.opens_at = indiaSchedule(input.opens_at);
      if (!input.opens_at)
        throw Error("Enter a valid opening date and time in Asia/Kolkata.");
    }
    const result = await db.rpc("ssg_course_store", {
      p_action: input.action,
      p_data: input,
    });
    if (result.error) throw Error(result.error.message);
    if (input.action === "prepare_letter") {
      const signed = await db.storage
        .from("course-store-letters")
        .createSignedUploadUrl(result.data.object_path, { upsert: false });
      if (!signed.data) throw Error("Private storage unavailable.");
      return reply({ id: result.data.id, url: signed.data.signedUrl });
    }
    return reply({ ok: true });
  } catch (e) {
    return reply(
      { error: e instanceof Error ? e.message : "Please retry." },
      400,
    );
  }
}
