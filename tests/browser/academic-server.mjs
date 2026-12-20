// Loopback-only UI fixture using actual course SQL, product components and PDF
// renderer. Fictional identities; never connects to production Supabase.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { courseTestDb } from "../support/course-db.mjs";
import { createCourseCertificate } from "../../lib/certificate-pdf.ts";
const t = await courseTestDb(), l = await t.learner("Fictional Test Learner");
await t.approveAll(l);
await t.identity(t.staff,"aal2");
await t.staffAction("schedule",{ title:"UI test",opens_at:new Date(Date.now()-60000).toISOString(),last_start_at:"infinity",published:true });
await t.identity(l.id);
const started = await t.exam("start"), id = started.attempt.id;
await t.db.exec("reset role");
const keys = (await t.db.query("select position,correct_answer from ssg_private.exam_attempt_questions where attempt_id=$1 order by position",[id])).rows;
await t.identity(l.id);
for(let i=0;i<keys.length;i++) await t.exam("answer",{ attempt_id:id,position:keys[i].position,answer:i<27?keys[i].correct_answer:(keys[i].correct_answer+1)%4,revision:0 });
await t.exam("submit",{attempt_id:id});
await t.identity(t.staff,"aal2");
await t.staffAction("grade",{attempt_id:id,model:0,metric:0,visuals:0,interpretation:0,finalize_incomplete:true,feedback:"Fictional incomplete grade for correction regression testing."});
const gradedAt=(await t.staffAction("read")).attempts[0].graded_at;
const bundle = await build({ entryPoints:["tests/browser/academic-entry.tsx"],bundle:true,write:false,platform:"browser",format:"iife",jsx:"automatic",tsconfig:"tsconfig.json",
 alias:{"next/link":path.resolve("tests/browser/link.tsx"),"next/navigation":path.resolve("tests/browser/academic-actions.ts"),"@/app/admin/courses/exam/actions":path.resolve("tests/browser/academic-actions.ts"),"@/app/courses/credential-actions":path.resolve("tests/browser/academic-actions.ts")},define:{"process.env.NODE_ENV":'"development"'} });
const css = (await Promise.all((await fs.readdir(".next/static/chunks")).filter(n=>n.endsWith(".css")).map(n=>fs.readFile(".next/static/chunks/"+n,"utf8")))).join("\n");
let queue = Promise.resolve();
const serial = fn => {const next=queue.then(fn);queue=next.catch(()=>{});return next;};
http.createServer(async(req,res)=>{
 const url = new URL(req.url,"http://127.0.0.1:5321");
 const send=(code,type,body,headers={})=>{res.writeHead(code,{"Content-Type":type,"Cache-Control":"no-store",...headers});res.end(body);};
 try {
  if(url.pathname==="/app.js")return send(200,"text/javascript",bundle.outputFiles[0].text);
  if(url.pathname==="/style.css")return send(200,"text/css",css);
  if(url.pathname==="/api/courses/status")return send(200,"application/json",JSON.stringify(await serial(async()=>{await t.identity(l.id);return t.rpc("ssg_course_academic_status",{});}))); 
  if(url.pathname==="/fixture/grade"&&req.method==="POST"){
   const chunks=[];for await(const c of req)chunks.push(c);const {fields:f}=JSON.parse(Buffer.concat(chunks));
   try { const saved=await serial(async()=>{await t.identity(t.staff,"aal2");return t.staffAction(f.correction==="on"?"correct_grade_external":f.external_review==="on"?"grade_external":"grade",{
    attempt_id:id,expected_graded_at:f.expected_graded_at,reason:f.correction_reason,external_review_confirmed:f.external_review==="on",review_notes:f.external_review_notes,interpretation:f.external_interpretation,
    model:Number(f.model),metric:Number(f.metric),visuals:Number(f.visuals),interpretation_marks:Number(f.interpretation),feedback:f.feedback,
   });});return send(200,"application/json",JSON.stringify({ok:true,message:`Published ${saved.total}/100. Certificate issued automatically.`}));
   }catch(e){return send(200,"application/json",JSON.stringify({message:e.message}));}
  }
  if(url.pathname==="/courses/power-bi-applied-analytics/certificate"){
   const record=await serial(async()=>{await t.identity(l.id);return t.rpc("ssg_course_credential",{p_issue:false});});
   if(record?.status!=="valid")return send(404,"text/plain","No certificate");
   return send(200,"application/pdf",await createCourseCertificate(record,"https://example.invalid",true),{"Content-Disposition":'attachment; filename="fictional-certificate.pdf"'});
  }
  if(url.pathname!=="/")return send(404,"text/plain","Not found");
  const initial=await serial(async()=>{await t.identity(l.id);return t.rpc("ssg_course_academic_status",{});});
  return send(200,"text/html; charset=utf-8",`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Academic result UI — fictional test</title><link rel="stylesheet" href="/style.css"></head><body><main class="frame course-area" style="padding:2rem"><h1>LOCAL TEST — FICTIONAL IDENTITIES</h1><p>Actual product components, SQL and PDF renderer. Test staff and learner shown together for QA only.</p><div id="root"></div></main><script>window.ACADEMIC_FIXTURE=${JSON.stringify({initial,attemptId:id,gradedAt}).replaceAll("<","\\u003c")};</script><script src="/app.js"></script></body></html>`);
 }catch(e){send(500,"text/plain",e.message);}
}).listen(5321,"127.0.0.1",()=>console.log("Academic UI fixture: http://127.0.0.1:5321"));
