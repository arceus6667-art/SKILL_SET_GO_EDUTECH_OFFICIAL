import { NextResponse } from "next/server";
import { uuid } from "@/lib/admin/data";
import { sessionDb } from "@/lib/supabase/server";
import { validateWorkUrl } from "@/lib/student/learning-format";

export async function GET(_:Request,{params}:{params:Promise<{kind:string;id:string}>}) {
  const {kind,id}=await params;
  if (!uuid(id)||!["resource","submission"].includes(kind)) return new Response(null,{status:404});
  const db=await sessionDb();
  if(!db) return new Response(null,{status:503});
  const result=await db.rpc("ssg_academic_file",{kind,target:id}).abortSignal(AbortSignal.timeout(10000));
  if (result.data?.status!=="ok") return new Response(null,{status:404});
  const row=result.data;
  const url=row.url ? validateWorkUrl(row.url,"demo") : (await db.storage.from(kind==="resource"?"learning-resources":"assignment-submissions")
    .createSignedUrl(row.path,90,{download:String(row.label||"file").replace(/[\r\n"\\/]/g,"_")})).data?.signedUrl;
  return url ? NextResponse.redirect(url,{headers:{"Cache-Control":"private, no-store"}}) : new Response(null,{status:404});
}
