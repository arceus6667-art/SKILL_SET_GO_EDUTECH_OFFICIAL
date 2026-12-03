"use server";
import { after } from "next/server";
import { runAutomation } from "@/lib/automation/worker";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getAdminAccess, uuid } from "@/lib/admin/data";
import { academicFileType, fileMatches } from "@/lib/admin/academic-files";
import { sessionDb } from "@/lib/supabase/server";
import { validateWorkUrl } from "@/lib/student/learning-format";

export type WorkState = { message?: string; ok?: boolean };
const limit = () => Math.floor(Math.max(1, Math.min(10, Number(process.env.SSG_ACADEMIC_UPLOAD_MB) || 10))) * 1024 * 1024;
const messages: Record<string,string> = { denied:"You do not have permission.", invalid:"Check the submitted fields.",
  locked:"This action is unavailable for the current record state.", missing:"The record could not be found.",
  requirements:"Completion requirements are still outstanding.", file:"Upload an available supported file.",
  url:"Use an approved HTTPS resource provider.", restricted:"Posting is temporarily restricted." };

export async function reserveAcademicFile(name:string,size:number) {
  const access = await getAdminAccess();
  if (access.status!=="admin" || !["super_admin","administrator","reviewer"].includes(access.staffRole)) return null;
  const type=academicFileType(name);
  if (!type || !Number.isInteger(size) || size<1 || size>limit()) return null;
  const db=await sessionDb();
  if (!db) return null;
  const { data: { user } }=await db.auth.getUser();
  if (!user) return null;
  const path=user.id+"/"+randomUUID();
  const result=await db.storage.from("learning-resources").createSignedUploadUrl(path);
  if (!result.data) return null;
  return { token:result.data.token,path,type,url:process.env.SUPABASE_URL!,key:process.env.SUPABASE_PUBLISHABLE_KEY! };
}

export async function academicAction(_:WorkState,form:FormData):Promise<WorkState> {
  const access=await getAdminAccess();
  if (access.status!=="admin") return { message:messages.denied };
  const op=String(form.get("op")??"");
  const curriculum=["domain","batch","task","resource","extension"];
  const assessments=["review","complete"];
  const inbox=["reply","note","ticket","seen","campaign","archive_campaign"];
  const rpc=curriculum.includes(op) ? "ssg_curriculum_write" : assessments.includes(op) ? "ssg_academic_assess" : inbox.includes(op) ? "ssg_academic_inbox" : null;
  if (!rpc) return {message:messages.invalid};
  const db=await sessionDb();
  if (!db) return {message:"The workspace is unavailable."};
  const field=(k:string)=>String(form.get(k)??"").trim();
  const values:Record<string,unknown>={};
  for (const k of ["title","slug","category","summary","code","state","instructions","deliverables","rules","path","url","description","outcome","feedback","message","cta","audience","priority"]) values[k]=field(k);
  for (const k of ["id","batch","domain","assigned"]) values[k]=uuid(field(k));
  for (const k of ["due","opens","closes","starts","ends","submissions_open"]) values[k]=field(k) ? field(k)+"+05:30" : null;
  for (const k of ["marks","week","capacity","pass_percent"]) values[k]=field(k)||null;
  for (const k of ["enabled","announce","flexible","extensions","required","floating"]) values[k]=field(k)==="yes" ? "yes" : "no";
  for (const k of ["domains","credentials","methods"]) values[k]=form.getAll(k).map(String);
  if (op==="campaign") {
    const targetKey={batch:"audience_batch",domain:"audience_domain",student:"audience_student",group:"audience_group"}[field("audience")];
    values.targets=targetKey ? form.getAll(targetKey).map(String).filter(Boolean) : [];
    if (field("cta") && !validateWorkUrl(field("cta"),"demo")) return {message:messages.url};
  }
  if (field("url") && !validateWorkUrl(field("url"),"demo")) return {message:messages.url};
  if (field("path")) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(field("path"))) return {message:messages.file};
    const file=await db.storage.from("learning-resources").download(field("path"));
    if (!file.data || file.data.size>limit() || !fileMatches(file.data.type,new Uint8Array(await file.data.arrayBuffer()))) return {message:messages.file};
  }
  const result=await db.rpc(rpc,{op,v:values}).abortSignal(AbortSignal.timeout(12000));
  if (result.data?.status!=="ok") return {message:messages[result.data?.status]??"The changes could not be saved. Check the dates, fields and permissions."};
  if (["complete","reply"].includes(op)) after(async()=>{await runAutomation();});
  revalidatePath("/admin","layout");
  revalidatePath("/student","layout");
  if (["batch","domain"].includes(op)) {
    revalidatePath("/");revalidatePath("/internships","layout");revalidatePath("/register");
  }
  return {ok:true,message:"Changes saved."};
}
