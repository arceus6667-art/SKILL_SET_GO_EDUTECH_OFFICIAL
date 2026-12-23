import { NextRequest, NextResponse } from "next/server";
import { sessionDb } from "@/lib/supabase/server";
import { internshipAction } from "@/lib/internship-server";
import { internshipFileMime } from "@/lib/internship-model";
import { validFileHeader } from "@/lib/course-files";
import { accountAccess } from "@/lib/auth";
import { randomUUID } from "node:crypto";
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
  try {
    const input = await request.json(),
      db = await sessionDb(true);
    if (!db) return reply({ error: "Sign in again." }, 401);
    if (input.mode === "resource") {
      if (!["admin", "reviewer"].includes((await accountAccess(true)).status))
        return reply({ error: "Staff verification required." }, 403);
      const identity = await db.auth.getUser();
      if (input.action === "prepare") {
        if (
          input.name?.toLowerCase().endsWith(".pdf") !== true ||
          !Number.isSafeInteger(input.size) ||
          input.size < 5 ||
          input.size > 10485760
        )
          return reply({ error: "Choose a PDF up to 10 MB." }, 400);
        const path = identity.data.user!.id + "/" + randomUUID(),
          signed = await db.storage
            .from("learning-resources")
            .createSignedUploadUrl(path);
        if (signed.error) throw Error("Storage unavailable");
        return reply({
          id: path,
          url: signed.data.signedUrl,
          mime: "application/pdf",
        });
      }
      if (
        typeof input.id !== "string" ||
        !input.id.startsWith(identity.data.user!.id + "/")
      )
        return reply({ error: "File unavailable." }, 403);
      const signed = await db.storage
        .from("learning-resources")
        .createSignedUrl(input.id, 60);
      if (signed.error) throw Error("Upload missing");
      const r = await fetch(signed.data.signedUrl, {
          headers: { Range: "bytes=0-15" },
          cache: "no-store",
        }),
        reader = r.body?.getReader();
      if (!reader || !r.ok) throw Error("File unavailable");
      const bytes = (await reader.read()).value ?? new Uint8Array();
      await reader.cancel();
      if (!validFileHeader("application/pdf", bytes))
        return reply({ error: "The file must be a valid PDF." }, 400);
      return reply({ ok: true, id: input.id });
    }
    if (input.action === "prepare") {
      const mime = internshipFileMime(
        String(input.name ?? ""),
        Number(input.size),
      );
      if (!mime)
        return reply(
          {
            error:
              "Choose a supported PDF, image, source, ZIP or project file up to 50 MB.",
          },
          400,
        );
      const ticket = await internshipAction(
        "reserve_file",
        { ...input, mime },
        true,
      );
      if (ticket.status !== "ok")
        return reply(
          {
            error:
              "Upload could not be reserved. Check your enrollment and file.",
          },
          409,
        );
      const signed = await db.storage
        .from("internship-evidence")
        .createSignedUploadUrl(ticket.path);
      if (signed.error) throw Error("Storage unavailable");
      return reply({ id: ticket.id, url: signed.data.signedUrl, mime });
    }
    const file = await internshipAction("file", { id: input.id }, true);
    if (file.status !== "ok") return reply({ error: "File unavailable." }, 403);
    const signed = await db.storage
      .from("internship-evidence")
      .createSignedUrl(file.path, 60);
    if (signed.error) throw Error("Upload not found");
    if (
      [
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/webp",
        "application/zip",
      ].includes(file.mime)
    ) {
      const response = await fetch(signed.data.signedUrl, {
        headers: { Range: "bytes=0-15" },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      const reader = response.body?.getReader();
      if (!response.ok || !reader) throw Error("File check failed");
      const chunk = await reader.read();
      await reader.cancel();
      const bytes = chunk.value ?? new Uint8Array();
      const valid =
        file.mime === "image/webp"
          ? new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
            new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
          : file.mime === "application/zip"
            ? bytes[0] === 80 && bytes[1] === 75
            : validFileHeader(file.mime, bytes);
      if (!valid)
        return reply(
          {
            error:
              "The file contents do not match its format. Export a standard file and retry.",
          },
          400,
        );
    }
    const result = await internshipAction(
      "finish_file",
      { id: input.id, server_secret: process.env.SSG_GATEWAY_SECRET },
      true,
    );
    if (result.status !== "ok")
      return reply({ error: "The upload is incomplete. Retry." }, 409);
    return reply({ ok: true, id: input.id });
  } catch {
    return reply(
      { error: "Upload could not finish. Keep this page open and retry." },
      503,
    );
  }
}
