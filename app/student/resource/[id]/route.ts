import { NextRequest, NextResponse } from "next/server";
import { sessionDb } from "@/lib/supabase/server";
import { internshipAction } from "@/lib/internship-server";
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const db = await sessionDb();
  if (!db) return new NextResponse("Sign in", { status: 401 });
  const { id } = await params;
  const state = await internshipAction("state");
  if (state.status !== "ok")
    return new NextResponse("Access denied", { status: 403 });
  const r = await internshipAction("resource", {
    id,
    enrollment: state.enrollment.id,
  });
  if (r.status !== "ok")
    return new NextResponse("Resource unavailable", { status: 403 });
  if (r.url) return NextResponse.redirect(r.url);
  const signed = await db.storage
    .from("learning-resources")
    .createSignedUrl(r.path, 60, { download: true });
  if (signed.error)
    return new NextResponse("Resource unavailable", { status: 404 });
  return NextResponse.redirect(signed.data.signedUrl);
}
