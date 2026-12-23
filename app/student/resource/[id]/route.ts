import { NextRequest, NextResponse } from "next/server";
import { sessionDb } from "@/lib/supabase/server";
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const db = await sessionDb();
    if (!db || (await db.auth.getUser()).data.user?.email_confirmed_at == null)
      return new NextResponse("Sign in to read this resource.", {
        status: 401,
      });
    const { id } = await params;
    const result = await db.rpc("ssg_handbook_read", {
      p_id: id,
      p_enrollment: request.nextUrl.searchParams.get("enrollment") || null,
    });
    if (result.error || result.data?.status !== "ok")
      return new NextResponse("Resource access is unavailable.", {
        status: 403,
      });
    if (result.data.url) return NextResponse.redirect(result.data.url);
    const reading = request.nextUrl.searchParams.get("mode") === "read";
    const signed = await db.storage
      .from("learning-resources")
      .createSignedUrl(result.data.path, 60);
    if (signed.error)
      return new NextResponse("Resource unavailable. Retry opening it.", {
        status: 404,
      });
    const range = request.headers.get("range");
    const response = await fetch(signed.data.signedUrl, {
      headers: range ? { Range: range } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      return new NextResponse("Resource could not load. Retry.", {
        status: 503,
      });
    const headers = new Headers({
      "Content-Type": "application/pdf",
      "Content-Disposition":
        (reading ? "inline" : "attachment") +
        '; filename="Skill-Set-Go-Resource.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Accept-Ranges": "bytes",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy":
        "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
    });
    if (response.headers.has("content-range"))
      headers.set("Content-Range", response.headers.get("content-range")!);
    return new NextResponse(response.body, {
      status: response.status,
      headers,
    });
  } catch {
    return new NextResponse("The resource could not load. Sign in and retry.", {
      status: 503,
    });
  }
}
