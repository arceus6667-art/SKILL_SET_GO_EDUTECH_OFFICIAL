import { NextRequest, NextResponse } from "next/server";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { adminFilter, csvRecords } from "@/lib/admin";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  if ((await accountAccess()).status !== "admin")
    return NextResponse.json(
      { error: "Administrator authentication and MFA required" },
      { status: 403 },
    );
  const db = await sessionDb();
  const filter = adminFilter(Object.fromEntries(request.nextUrl.searchParams));
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; offset < 10000; offset += 250) {
    const { data, error } = await db!.rpc("ssg_admin_read", {
      p_section: "students-records",
      p_filter: { ...filter, offset, limit: 250 },
    });
    if (error || data?.status !== "ok" || !Array.isArray(data.rows))
      return NextResponse.json(
        { error: "Export could not be prepared" },
        { status: 503 },
      );
    if (Number(data.total) > 10000)
      return NextResponse.json(
        {
          error: "Filter by batch or domain to export at most 10,000 students",
        },
        { status: 422 },
      );
    rows.push(...data.rows);
    if (rows.length >= Number(data.total) || !data.rows.length) break;
  }
  return new Response("\ufeff" + csvRecords(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="skillsetgo-students-weekly-status.csv"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
