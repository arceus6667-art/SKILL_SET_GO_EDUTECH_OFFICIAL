import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";
import { completionEmail, completionMime } from "../lib/course-completion-email.ts";

const record = { certificate_name: "विद्यार्थी <script>", document_number: "SSG-PBI-TEST123", verification_token: "00000000-0000-4000-8000-000000000001", issued_at: "2026-12-26T12:00:00Z" };
test("Completion email preserves Unicode, escapes HTML and attaches the exact credential PDF", () => {
 const mail = completionEmail(record);
 assert.ok(mail.html.includes("विद्यार्थी &lt;script&gt;"));
 assert.ok(!mail.html.includes("<script>"));
 assert.ok(mail.text.includes(record.certificate_name));
 assert.ok(mail.html.includes("28 Estimated Learning Hours"));
 assert.ok(!mail.html.includes("/100"));
 const pdf = Buffer.from("%PDF-test-exact-bytes");
 const mime = Buffer.from(completionMime(record,"learner@example.com",pdf),"base64url").toString();
 assert.ok(mime.includes("From: Skill Set Go Edutech <noreply@skillsetgoedutech.in>"));
 assert.ok(mime.includes('filename="SSG-PBI-TEST123.pdf"'));
 assert.ok(mime.includes(pdf.toString("base64")));
 assert.ok(mime.includes("multipart/alternative"));
 assert.throws(()=>completionMime(record,"a@example.com\r\nBcc:someone@example.com",pdf));
});

test("Issued credential email queue is unique, private, eligibility-gated and safe against duplicate/unknown sends", async () => {
 const t=await courseTestDb(); const {db}=t;
 try {
  const a=await t.learner("Eligible Learner"), b=await t.learner("Not Complete"), c=await t.learner("Eligible Third");
  await db.exec("reset role");
  // Isolate delivery behavior; grading eligibility itself is covered by exam tests.
  await db.exec("create or replace function ssg_private.course_complete(p_enrollment uuid) returns boolean language sql stable as $$select certificate_name <> 'Not Complete' from public.course_enrollments where id=p_enrollment$$");
  await db.exec(await fs.readFile("supabase/migrations/20261226195649_course_completion_email.sql","utf8"));
  const issue=async(l,id)=>db.query("insert into public.course_credentials(enrollment_id,certificate_name,document_number) values($1,'Test Learner',$2)",[l.enrollment.id,id]);
  await issue(a,"SSG-PBI-FIRST"); await issue(b,"SSG-PBI-INELIGIBLE"); await issue(c,"SSG-PBI-THIRD");
  assert.equal((await db.query("select count(*)::int n from ssg_private.course_completion_emails")).rows[0].n,2);
  await db.exec("update public.course_credentials set status='valid'");
  assert.equal((await db.query("select count(*)::int n from ssg_private.course_completion_emails")).rows[0].n,2);
  const mail=(action,data={},secret="test-server-secret")=>t.rpc("ssg_course_completion_mail",{p_secret:secret,p_action:action,p_data:data});
  await db.exec("set role anon");
  await assert.rejects(()=>db.query("select * from ssg_private.course_completion_emails"));
  await assert.rejects(()=>mail("claim",{},"wrong"));
  const first=await mail("claim",{document_number:"SSG-PBI-FIRST"});
  assert.equal(first.status,"claimed"); assert.equal(first.credential.document_number,"SSG-PBI-FIRST");
  assert.equal((await mail("claim",{document_number:"SSG-PBI-FIRST"})).status,"empty");
  await assert.rejects(()=>mail("finish",{document_number:"SSG-PBI-FIRST",claim_token:"wrong",outcome:"sent",message_id:"provider-1"}));
  const done={document_number:"SSG-PBI-FIRST",claim_token:first.claim_token,outcome:"sent",message_id:"provider-1"};
  assert.equal((await mail("finish",done)).status,"sent"); assert.equal((await mail("finish",done)).status,"sent");
  const third=await mail("claim",{document_number:"SSG-PBI-THIRD"});
  const thirdData={document_number:"SSG-PBI-THIRD",claim_token:third.claim_token};
  assert.equal((await mail("finish",{...thirdData,outcome:"not_sent",error:"render failed"})).status,"queued");
  const retry=await mail("claim",{document_number:"SSG-PBI-THIRD"});
  assert.notEqual(retry.claim_token,third.claim_token);
  assert.equal((await mail("finish",{...thirdData,claim_token:retry.claim_token,outcome:"unknown"})).status,"needs_attention");
  assert.equal((await mail("claim")).status,"empty");
  await db.exec("reset role");
  assert.equal((await db.query("select count(*)::int n from public.course_audit where action='course.completion_email_sent'")).rows[0].n,1);
  await db.exec("update ssg_private.course_completion_emails set status='queued' where document_number='SSG-PBI-THIRD'; update public.course_credentials set status='revoked' where document_number='SSG-PBI-THIRD'");
  assert.equal((await mail("claim")).status,"cancelled");
 } finally { await db.close(); }
});
