import { sessionDb } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params,
    db = await sessionDb();
  if (!db || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    return new NextResponse("Not found", { status: 404 });
  const state = await db.rpc("ssg_course_store", {
    p_action: "state",
    p_data: {},
  });
  const p = state.data?.purchases?.find(
    (p: { id: string; status: string }) => p.id === id && p.status === "paid",
  );
  if (!p?.fulfillment?.object_path || p.fulfillment.status !== "ready")
    return new NextResponse("Not found", { status: 404 });
  const signed = await db.storage
    .from("course-store-letters")
    .createSignedUrl(p.fulfillment.object_path, 60, {
      download: "Skill-Set-Go-Letter-of-Appreciation.pdf",
    });
  if (!signed.data)
    return new NextResponse("File unavailable", { status: 404 });
  const response = NextResponse.redirect(signed.data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
