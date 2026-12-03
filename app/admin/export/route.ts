import { NextRequest } from "next/server";
import { adminRead, filters, getAdminAccess } from "@/lib/admin/data";
import { csvField } from "@/lib/admin/csv";
import { canRead, labelFor, paymentColumns, weeklyColumns } from "@/lib/admin/modules";

export async function GET(request: NextRequest) {
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const section = query.kind === "payments" ? "payments" : "students-records";
  const access = await getAdminAccess();
  if (access.status !== "admin" || !canRead(access.staffRole, section)) return new Response(null, { status: 403 });
  const columns = section === "payments" ? paymentColumns : weeklyColumns;
  const initial = await adminRead(section, filters(query, undefined, 0, 250));
  if (!initial) return new Response("Export unavailable", { status: 503 });
  if (initial.total > 10000) return new Response("Narrow the export by batch or domain.", { status: 422 });
  const entries = [columns.map(labelFor).map(csvField).join(",")];
  let offset = 0, current = initial;
  while (true) {
    for (const row of current.rows) entries.push(columns.map((column) => csvField(column === "amount_minor" ? Number(row[column]) / 100 : row[column])).join(","));
    offset += current.rows.length;
    if (current.rows.length < 250 || offset >= initial.total) break;
    const page = await adminRead(section, filters(query, undefined, offset, 250));
    if (!page) return new Response("Export unavailable", { status: 503 });
    current = page;
  }
  return new Response("\ufeff" + entries.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="ssg-' + section + '.csv"', "Cache-Control": "private, no-store" } });
}
