"use server";
import { PDFDocument } from "pdf-lib";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getAdminAccess,uuid } from "@/lib/admin/data";
import { sessionDb } from "@/lib/supabase/server";
import { parseLayout,renderCredential } from "@/lib/automation/pdf";
import { emailReady,runAutomation } from "@/lib/automation/worker";

export type DeliveryState={ok?:boolean;message?:string};
const failure:Record<string,string>={entitlement:"This enrollment has no active entitlement.",completion:"An authorized completion approval is required.",
  duplicate:"A valid document of this type already exists.",file:"Choose a valid approved file.",locked:"This job cannot be retried in its current state.",
  confirm:"Bulk delivery requires confirmation and between 1 and 100 unique recipients.",denied:"Only authorized administrators may manage this record."};
export async function deliveryAction(_:DeliveryState,form:FormData):Promise<DeliveryState>{
  const auth=await getAdminAccess();
  if(auth.status!=="admin"||!["administrator","super_admin"].includes(auth.staffRole))return {message:failure.denied};
  const db=await sessionDb();
  if(!db)return {message:"The service is unavailable."};
  const field=(key:string)=>String(form.get(key)??"").trim();
  const op=field("op");
  const v:Record<string,unknown>={id:uuid(field("id")),enrollment:uuid(field("enrollment")),scope_id:uuid(field("scope_id")),
    attachments:form.getAll("attachments").map(String).filter(x=>uuid(x)),selected:form.getAll("selected").map(String).filter(x=>uuid(x))};
  for(const k of ["kind","title","version","reason","subject","body","scope","confirm","key","slug","difficulty","state"])v[k]=field(k);
  for(const k of ["provision","offer","welcome","paused","completion","certificate_email","support_email","assignment_email"])v[k]=field(k)==="yes";
  if(field("schedule"))v.schedule=field("schedule")+"+05:30";
  if(field("expiry"))v.expiry=field("expiry")+"+05:30";
  const invoke=async(action:string,data:Record<string,unknown>)=>{
    const result=await db.rpc("ssg_staff_delivery",{op:action,v:data}).abortSignal(AbortSignal.timeout(10000));
    if(result.error||result.data?.status!=="ok")throw new Error(result.data?.status??"database");
    return result.data;
  };
  try {
    if(op==="template"||op==="upload"||op==="generate"){
      const supplied=form.get("file");
      const file=supplied instanceof File && supplied.size>0 ? supplied : null;
      if(file&&file.size>3*1024*1024)return {message:"Upload a file no larger than 3 MB."};
      if(op==="template"){
        if(!file||!["application/pdf","image/png","image/jpeg"].includes(file.type)||!field("approved"))return {message:"Provide the authorized template and confirm approval."};
        const layout=parseLayout(JSON.parse(field("layout")));
        const bytes=new Uint8Array(await file.arrayBuffer());
        await renderCredential(bytes,file.type,layout,{student_name:"Sample Student",document_number:"SSG-SAMPLE-000000"});
        const {data:{user}}=await db.auth.getUser();
        if(!user)return {message:failure.denied};
        const path=user.id+"/"+randomUUID();
        const upload=await db.storage.from("ssg-document-templates").upload(path,file,{contentType:file.type,upsert:false});
        if(upload.error)throw new Error("file");
        await invoke("template",{...v,path,layout});
      }else{
        if(op==="upload"&&(!file||file.type!=="application/pdf"||!Buffer.from(await file.slice(0,5).arrayBuffer()).equals(Buffer.from("%PDF-"))))throw new Error("file");
        const reserved=await invoke("reserve_document",v);
        const doc=reserved.document;
        if(doc.status==="valid")throw new Error("duplicate");
        let pdf:Buffer;
        if(file&&op==="upload"){
          pdf=Buffer.from(await file.arrayBuffer());
          if(!(await PDFDocument.load(pdf)).getPageCount())throw new Error("file");
        }
        else {
          if(!reserved.template)return {message:"Upload and approve a template for this document type first."};
          const t=reserved.template;
          const background=await db.storage.from("ssg-document-templates").download(t.background);
          if(!background.data)throw new Error("file");
          pdf=Buffer.from(await renderCredential(new Uint8Array(await background.data.arrayBuffer()),t.mime,parseLayout(t.layout),
            {...reserved.context,...doc},doc.verification_token));
        }
        const stored=await db.storage.from("ssg-student-documents").upload(doc.student_storage_path,pdf,{contentType:"application/pdf",upsert:false});
        if(stored.error)throw new Error("file");
        await invoke("publish_document",{id:doc.id,version:op==="upload"?"manual":reserved.template.version});
      }
    }else{
      if(op==="site_save"){
        const input=JSON.parse(field("json"));
        if(!input||typeof input!=="object"||Array.isArray(input)||field("json").length>16000)throw new Error("invalid");
        v.value=input;
      }
      if(op==="compose"&&!emailReady())return {message:"Company email is not configured."};
      await invoke(op,v);
      if(["compose","run_onboarding","retry_mail","retry_completion"].includes(op))after(async()=>{await runAutomation();});
    }
    revalidatePath("/admin","layout");
    revalidatePath("/student","layout");
    if(["site_save","course_save","policy_publish","site_announcement"].includes(op))revalidatePath("/","layout");
    return {ok:true,message:op==="compose"?"Email queued. Check delivery history.":"Changes saved."};
  }catch(error){
    const code=error instanceof Error?error.message:"";
    return {message:failure[code]??"The operation could not be completed. Check the fields, template and service configuration."};
  }
}
