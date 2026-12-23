import { NextRequest, NextResponse } from "next/server";
import { internshipAction } from "@/lib/internship-server";
import { sessionDb } from "@/lib/supabase/server";
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const f = await internshipAction("file", { id });
    if (f.status !== "ok" || !f.uploaded)
      return new NextResponse("File unavailable", { status: 404 });
    const db = await sessionDb();
    const signed = await db!.storage
      .from("internship-evidence")
      .createSignedUrl(f.path, 60, { download: f.name });
    if (signed.error) throw Error("Unavailable");
    const r = NextResponse.redirect(signed.data.signedUrl);
    r.headers.set("Cache-Control", "private, no-store");
    r.headers.set("Referrer-Policy", "no-referrer");
    return r;
  } catch {
    return new NextResponse(
      "Sign in with an authorized account to download this file.",
      { status: 403 },
    );
  }
}
