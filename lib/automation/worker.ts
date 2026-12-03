import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { siteUrl } from "@/lib/site-config";
import { parseLayout, renderCredential } from "./pdf";
import { fillTemplate, welcomeBody, welcomeSubject } from "./templates";

export function workerDb() {
  const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
  return url&&key ? createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}) : null;
}
type Client=NonNullable<ReturnType<typeof workerDb>>;
const idPattern=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const emailPattern=/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const docBucket="ssg-student-documents";
const templateBucket="ssg-document-templates";

export const emailReady=()=>Boolean(process.env.SSG_EMAIL_ENABLED === "true" && process.env.RESEND_API_KEY && emailPattern.test(process.env.EMAIL_FROM_ADDRESS??""));
export const workerReady=()=>Boolean(process.env.SUPABASE_SECRET_KEY && process.env.SUPABASE_URL);
export const setupReady=()=>Boolean((process.env.SSG_ACTIVATION_SECRET??"").length>=32);
const normalizedCodes=new Set(["layout","template_page_count","template_resolution","text_does_not_fit","template_missing","manual_offer","manual_email",
  "staff_identity","existing_batch","email_unconfigured","payment_or_approval","file","entitlement","completion","duplicate","identity","enrollment","revoked"]);
function code(error:unknown){
  return error instanceof Error && normalizedCodes.has(error.message) ? error.message : "processing_error";
}

export async function workerCall(db:Client,op:string,v:Record<string,unknown>={}) {
  const {data,error}=await db.rpc("ssg_automation_worker",{op,v}).abortSignal(AbortSignal.timeout(10000));
  if(error||!data)throw new Error("database");
  if(!["ok","empty","blocked"].includes(data.status))throw new Error(data.status);
  return data;
}
function accessToken(id:string){
  const secret=process.env.SSG_ACTIVATION_SECRET;
  if(!idPattern.test(id)||!secret||!setupReady())throw new Error("email_unconfigured");
  return id+"."+createHmac("sha256",secret).update("ssg-activate:"+id).digest("base64url");
}
export function verifyAccessToken(token:string){
  const [id,digest,...rest]=token.split(".");
  if(rest.length||!digest||!idPattern.test(id??"")||!setupReady())return null;
  const actual=Buffer.from(token),expected=Buffer.from(accessToken(id));
  return actual.length===expected.length&&timingSafeEqual(actual,expected)?id:null;
}

type Reserved = { document:{status:string;student_storage_path:string;verification_token:string}; template:{background:string;mime:string;layout:unknown;version:string}|null; context:Record<string,unknown> };

async function storeCredential(db:Client,reserve:Reserved) {
  const {document:doc,template}=reserve;
  if(doc.status==="valid")return template?.version??"existing";
  if(!template)throw new Error("template_missing");
  const stored=await db.storage.from(templateBucket).download(template.background);
  if(!stored.data)throw new Error("file");
  const pdf=await renderCredential(new Uint8Array(await stored.data.arrayBuffer()),template.mime,parseLayout(template.layout),{...reserve.context,...doc},doc.verification_token);
  const result=await db.storage.from(docBucket).upload(doc.student_storage_path,Buffer.from(pdf),{contentType:"application/pdf",upsert:false});
  if(result.error&&!(await db.storage.from(docBucket).exists(doc.student_storage_path)).data)throw new Error("file");
  return template.version;
}

async function completion(db:Client) {
  const run=async(op:string,v:Record<string,unknown>={})=>{
    const r=await db.rpc("ssg_completion_worker",{op,v}).abortSignal(AbortSignal.timeout(12000));
    if(r.error||!r.data||!["ok","empty","blocked"].includes(r.data.status))throw new Error(r.data?.status??"database");
    return r.data;
  };
  const claim=await run("claim");
  if(claim.status!=="ok")return false;
  const lock={id:claim.id,lease:claim.lease};
  try{
    const version=await storeCredential(db,claim);
    await run("publish",{...lock,version});
  }catch(error){
    await run("error",{...lock,error:code(error)});
  }
  return true;
}

async function onboard(db:Client) {
  const job=await workerCall(db,"onboarding_claim");
  if(job.status!=="ok")return false;
  const lock={id:job.id,lease:job.lease};
  try {
    let user=job.user;
    if(!user){
      const created=await db.auth.admin.createUser({email:job.email,email_confirm:false});
      if(!created.data.user)throw new Error("identity");
      user=created.data.user.id;
    }
    await workerCall(db,"provision",{...lock,user});
    const reserve=await workerCall(db,"reserve_offer",lock);
    const doc=reserve.document;
    if(doc.status!=="valid"){
      if(job.settings.offer!==true)throw new Error("manual_offer");
      const version=await storeCredential(db,reserve);
      await workerCall(db,"publish_offer",{...lock,version});
    }
    if(job.settings.welcome!==true&&!job.manual)throw new Error("manual_email");
    if(!emailReady()||!setupReady())throw new Error("email_unconfigured");
    const body=fillTemplate(String(job.settings.body??welcomeBody),reserve.context);
    const subject=fillTemplate(String(job.settings.subject??welcomeSubject),reserve.context);
    await workerCall(db,"welcome",{...lock,body,subject});
  }catch(error){
    await workerCall(db,"onboarding_error",{...lock,error:code(error)});
  }
  return true;
}

async function mail(db:Client){
  if(!emailReady())return false;
  const batch=await workerCall(db,"mail_claim");
  if(batch.status!=="ok")return false;
  const job=batch.job,lock={id:job.id,lease:job.lease};
  try{
    if(batch.documents.length!==job.attachment_ids.length)throw new Error("file");
    const attachments=[];
    let size=0;
    for(const doc of batch.documents){
      const file=await db.storage.from(docBucket).download(doc.path);
      if(!file.data)throw new Error("file");
      size+=file.data.size;
      if(size>10*1024*1024)throw new Error("file");
      attachments.push({filename:doc.number+".pdf",content:Buffer.from(await file.data.arrayBuffer()).toString("base64")});
    }
    let body=String(job.body);
    if(job.onboarding_id) {
      if(Date.parse(job.signup_until)<=Date.now())throw new Error("identity");
      body=fillTemplate(body,{secure_account_setup_link:new URL("/auth/activate#"+accessToken(job.id),siteUrl).href});
    }
    const from=process.env.EMAIL_FROM_ADDRESS!;
    const reply=process.env.EMAIL_REPLY_TO;
    const response=await fetch("https://api.resend.com/emails",{
      method:"POST",cache:"no-store",signal:AbortSignal.timeout(11000),headers:{Authorization:"Bearer "+process.env.RESEND_API_KEY,
        "Content-Type":"application/json","Idempotency-Key":"ssg-mail-"+job.id},body:JSON.stringify({
        from:"Skill Set Go Edutech <"+from+">",to:[job.recipient],subject:job.subject,text:body,attachments,
        ...(reply&&emailPattern.test(reply)?{reply_to:reply}:{}),
      }),
    });
    const result=await response.json().catch(()=>null);
    if(!response.ok||typeof result?.id!=="string"){
      await workerCall(db,"mail_error",{...lock,error:"provider_"+response.status,terminal:response.status>=400&&response.status<500&&![408,409,429].includes(response.status)});
    }else await workerCall(db,"mail_accept",{...lock,provider_id:result.id});
  }catch(error){
    const failure=code(error);
    await workerCall(db,"mail_error",{...lock,error:failure,terminal:["file","identity","email_unconfigured"].includes(failure)});
  }
  return true;
}

export async function runAutomation(){
  const db=workerDb();
  if(!db||!workerReady())return {configured:false};
  try {
    const onboarded=emailReady() && await onboard(db);
    const credential=await completion(db);
    const mailed=await mail(db);
    return {configured:true,onboarded,credential,mailed};
  }catch{
    return {configured:true,failed:true};
  }
}
