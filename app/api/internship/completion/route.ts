import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { internshipAction } from "@/lib/internship-server";
import { sessionDb } from "@/lib/supabase/server";
import { createInternshipPdf } from "@/lib/internship-pdf";
import { siteUrl } from "@/lib/site-config";
import type { InternshipDocument } from "@/lib/internship-model";
export const runtime = "nodejs";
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
  try {
    if (!process.env.SSG_GATEWAY_SECRET)
      throw Error("Document service is not configured.");
    const { enrollment } = await request.json(),
      state = await internshipAction("state", { enrollment }, true);
    if (state.status !== "ok")
      return reply({ error: "Enrollment access required." }, 403);
    const application = await internshipAction(
      "complete",
      { enrollment },
      true,
    );
    if (application.status !== "ok")
      return reply(
        {
          error:
            application.reasons?.join(". ") ??
            "Completion requirements are not met.",
        },
        409,
      );
    const data = await internshipAction(
        "completion_files",
        { enrollment },
        true,
      ),
      db = await sessionDb(true);
    for (const record of data.documents as InternshipDocument[]) {
      if (record.status === "valid") continue;
      const pdf = await createInternshipPdf(record, siteUrl, {
        start: new Date(state.batch.starts_at).toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
        }),
        end: new Date(state.batch.ends_at).toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
        }),
      });
      const objectPath = enrollment + "/" + record.id + ".pdf";
      // Immutable objects + exact content comparison make an interrupted retry safe.
      const upload = await db!.storage
        .from("internship-documents")
        .upload(objectPath, pdf, {
          contentType: "application/pdf",
          upsert: false,
        });
      if (upload.error) {
        const old = await db!.storage
          .from("internship-documents")
          .download(objectPath);
        if (
          old.error ||
          !old.data ||
          !Buffer.from(await old.data.arrayBuffer()).equals(pdf)
        )
          throw Error(
            "Document storage needs staff review. No credential was published.",
          );
      }
      const published = await internshipAction(
        "publish_document",
        {
          enrollment,
          id: record.id,
          sha256: createHash("sha256").update(pdf).digest("hex"),
          server_secret: process.env.SSG_GATEWAY_SECRET,
        },
        true,
      );
      if (published.status !== "ok")
        throw Error("Eligibility changed. Contact staff before retrying.");
    }
    return reply({ ok: true });
  } catch (error) {
    console.error("Internship document generation failed", {
      message: error instanceof Error ? error.message : "Unknown",
    });
    return reply(
      {
        error:
          "Document generation could not finish. Your application and document IDs are preserved. Retry or contact staff.",
      },
      503,
    );
  }
}
