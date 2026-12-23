import { NextRequest, NextResponse } from "next/server";
import { accountAccess } from "@/lib/auth";
import { internshipAction } from "@/lib/internship-server";
export async function GET(request: NextRequest) {
  if ((await accountAccess()).status !== "admin")
    return new NextResponse("Administrator access required", { status: 403 });
  const result = await internshipAction(
    "staff_state",
    Object.fromEntries(request.nextUrl.searchParams),
  );
  const columns = ["name", "email", "student_id", "domain_id", "batch_id"];
  const cell = (v: unknown) =>
    '"' +
    String(v ?? "")
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const csv = [
    columns.join(","),
    ...result.students.map((r: Record<string, unknown>) =>
      columns.map((c) => cell(r[c])).join(","),
    ),
  ].join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="internship-students-page.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
