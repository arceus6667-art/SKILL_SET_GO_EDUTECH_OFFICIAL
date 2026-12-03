import { NextRequest } from "next/server";
import { academicRead, record, cell } from "@/lib/admin/academic";
import { getAdminAccess } from "@/lib/admin/data";
import { csvField } from "@/lib/admin/csv";
import { canRead } from "@/lib/admin/modules";

export async function GET(request:NextRequest) {
  const access=await getAdminAccess();
  if(access.status!=="admin"||!canRead(access.staffRole,"weekly-tracking")) return new Response(null,{status:403});
  const query=Object.fromEntries(request.nextUrl.searchParams);
  const initial=await academicRead("weekly-tracking",query,undefined,0,250);
  if(!initial) return new Response("Export unavailable",{status:503});
  if(initial.total>10000) return new Response("Narrow the export by batch or domain.",{status:422});
  const headers=["Name","Student ID","Batch","Domain",
    ...[1,2,3,4].flatMap(n=>["Required","Submitted","Assessed","Approved","Marks","Maximum marks","Revisions"].map(k=>"Week "+n+" "+k)),
    "Submitted weeks","Assessed weeks","Eligible","Approval"];
  const lines=[headers.map(csvField).join(",")];
  let page=initial, offset=0;
  while(true) {
    for(const row of page.rows) {
      const p=record(row.progress),weeks=record(p.weeks);
      const values=[row.name,row.student_id,row.batch,row.domain,...[1,2,3,4].flatMap(n=>{
        const w=record(weeks[String(n)]);return [w.required,w.submitted,w.assessed,w.approved,w.marks,w.max_marks,w.revisions];
      }),Object.values(weeks).filter(w=>record(w).submitted===record(w).required).length,
       Object.values(weeks).filter(w=>record(w).assessed===record(w).required).length,p.eligible,cell(p.approval)];
      lines.push(values.map(csvField).join(","));
    }
    offset+=page.rows.length;
    if(page.rows.length<250||offset>=initial.total) break;
    const next=await academicRead("weekly-tracking",query,undefined,offset,250);
    if(!next) return new Response("Export unavailable",{status:503});
    page=next;
  }
  return new Response("\ufeff"+lines.join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=ssg-weekly-tracking.csv","Cache-Control":"private, no-store"}});
}
