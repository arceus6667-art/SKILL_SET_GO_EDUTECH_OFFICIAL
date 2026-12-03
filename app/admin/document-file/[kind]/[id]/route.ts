import { NextResponse } from "next/server";
import { uuid } from "@/lib/admin/data";
import { sessionDb } from "@/lib/supabase/server";
import { parseLayout,renderCredential } from "@/lib/automation/pdf";
export async function GET(request:Request,{params}:{params:Promise<{kind:string;id:string}>}){
  const {kind,id}=await params;
  if(!uuid(id)||!["document","template"].includes(kind))return new Response(null,{status:404});
  const db=await sessionDb();
  if(!db)return new Response(null,{status:404});
  const result=await db.rpc("ssg_staff_delivery",{op:kind==="document"?"document_file":"template_read",v:{id}}).abortSignal(AbortSignal.timeout(10000));
  if(result.data?.status!=="ok")return new Response(null,{status:404});
  if(kind==="document"){
    const row=result.data;
    const signed=await db.storage.from("ssg-student-documents").createSignedUrl(row.path,90,new URL(request.url).searchParams.has("download")?{download:row.number+".pdf"}:{});
    return signed.data?NextResponse.redirect(signed.data.signedUrl,{headers:{"Cache-Control":"private, no-store"}}):new Response(null,{status:404});
  }
  try{
    const t=result.data.template;
    const file=await db.storage.from("ssg-document-templates").download(t.background);
    if(!file.data)return new Response(null,{status:404});
    const pdf=await renderCredential(new Uint8Array(await file.data.arrayBuffer()),t.mime,parseLayout(t.layout),{
      student_name:"Sample Student",student_id:"SSG999",internship_domain:"Web Development",batch_id:"SAMPLE",
      start_date:"2026-12-15",end_date:"2027-01-15",issued_on:"2026-12-10",document_number:"SSG-SAMPLE-000000",
    });
    return new Response(Buffer.from(pdf),{headers:{"Content-Type":"application/pdf","Cache-Control":"private, no-store","Content-Disposition":"inline; filename=sample.pdf"}});
  }catch{return new Response("Template preview could not be generated.",{status:422});}
}
