import { test } from "node:test";
import assert from "node:assert/strict";
import { courseTestDb } from "./support/course-db.mjs";
import { academicRevision } from "../lib/course-academic.ts";

test("Incomplete never overwrites entered marks; finalized zero-grade correction is atomic and preserves the exam", async () => {
  const t=await courseTestDb();
  try {
    const l=await t.learner("Correction Test Learner"); await t.approveAll(l);
    await t.identity(t.staff,"aal2");
    await t.staffAction("schedule",{title:"Correction test",opens_at:new Date(Date.now()-60000).toISOString(),last_start_at:"infinity",published:true});
    await t.identity(l.id); const started=await t.exam("start"), id=started.attempt.id;
    await t.db.exec("reset role");
    const keys=(await t.db.query("select position,correct_answer from ssg_private.exam_attempt_questions where attempt_id=$1 order by position",[id])).rows;
    await t.identity(l.id);
    for(let i=0;i<keys.length;i++)await t.exam("answer",{attempt_id:id,position:keys[i].position,answer:i<27?keys[i].correct_answer:(keys[i].correct_answer+1)%4,revision:0});
    await t.exam("submit",{attempt_id:id});await t.identity(t.staff,"aal2");
    const rubric={attempt_id:id,model:10,metric:10,visuals:15,interpretation:5,finalize_incomplete:true,feedback:"Explicit incomplete assessment for regression testing."};
    await assert.rejects(t.staffAction("grade",rubric),/Marks were not published/);
    assert.equal((await t.staffAction("read")).attempts[0].status,"under_review");
    await t.staffAction("grade",{...rubric,model:0,metric:0,visuals:0,interpretation:0});
    const before=(await t.staffAction("read")).attempts[0];assert.equal(before.total_marks,54);
    const correction={attempt_id:id,expected_graded_at:before.graded_at,reason:"Correct the mistakenly selected incomplete assessment mode.",external_review_confirmed:true,
      model:10,metric:10,visuals:15,interpretation_marks:5,review_notes:"Staff reviewed the dashboard outside the portal, checking relationships, metric and visuals.",interpretation:"The learner explained the attendance trend and department differences.",feedback:"Actual assessed practical rubric published after correcting the mode."};
    await assert.rejects(t.staffAction("correct_grade_external",{...correction,review_notes:""}),/Record/);
    assert.equal((await t.staffAction("read")).attempts[0].status,"finalized","A failed correction must roll back reopening");
    assert.equal((await t.staffAction("read")).attempts[0].total_marks,54);
    await t.identity(l.id);await assert.rejects(t.staffAction("correct_grade_external",correction),/staff/);
    await t.identity(t.staff,"aal2");
    const saved=await t.staffAction("correct_grade_external",correction);
    assert.equal(saved.total,94);assert.equal(saved.mcq_marks,54);assert.equal(saved.operation_marks,40);assert.equal(saved.credential_status,"valid");
    await assert.rejects(t.staffAction("correct_grade_external",correction),/result changed/);
    await t.identity(l.id);const state=await t.exam("state");assert.equal(state.attempt.id,id);assert.equal(state.attempt.deadline,started.attempt.deadline);
    const academic=await t.rpc("ssg_course_academic_status",{});assert.equal(academic.credential.status,"valid");assert.equal(academic.leaderboard[0].marks,94);
  } finally {await t.db.close();}
});

test("Published external review preserves 54/60, issues a certificate and shares only final name/marks", async () => {
  const t = await courseTestDb();
  try {
    const l = await t.learner("Learner With External Review");
    await t.approveAll(l);
    await t.identity(t.staff, "aal2");
    await t.staffAction("schedule", { title: "External review test", opens_at: new Date(Date.now()-60000).toISOString(), last_start_at: "infinity", published: true });
    await t.identity(l.id);
    const started = await t.exam("start"), id = started.attempt.id;
    await t.db.exec("reset role");
    const keys = (await t.db.query("select position,correct_answer from ssg_private.exam_attempt_questions where attempt_id=$1 order by position", [id])).rows;
    await t.identity(l.id);
    for (let n = 0; n < keys.length; n++) await t.exam("answer", { attempt_id:id, position:keys[n].position, answer:n<27?keys[n].correct_answer:(keys[n].correct_answer+1)%4, revision:0 });
    await t.exam("submit", { attempt_id:id });
    const read = () => t.rpc("ssg_course_academic_status", {});
    const pending = await read();
    assert.equal(pending.exam.mcq_marks,54);
    assert.equal(pending.exam.total_marks,null);
    assert.equal(pending.exam.dashboard_missing,true);
    assert.equal(pending.credential,null);
    assert.deepEqual(pending.leaderboard,[]);
    const grade = { attempt_id:id, external_review_confirmed:true,
      review_notes:"Dashboard reviewed in a supervised screen share; model, weighted metric, visuals and slicer checked.",
      interpretation:"Learner explained the weighted attendance trend by department.",
      model:4,metric:4,visuals:6,interpretation_marks:2,feedback:"Published after review of the externally supplied work." };
    await assert.rejects(t.staffAction("grade_external",grade), /staff/);
    await t.identity(t.marker);
    await assert.rejects(t.staffAction("grade_external",grade), /staff/);
    await t.identity(t.marker,"aal2");
    await assert.rejects(t.staffAction("grade_external",{...grade, external_review_confirmed:false}),/Confirm/);
    await assert.rejects(t.staffAction("grade_external",{...grade, review_notes:""}),/Record/);
    const failed = await t.staffAction("grade_external",{...grade, interpretation_marks:1});
    assert.equal(failed.total,69);
    assert.equal(failed.passed,false);
    await t.identity(l.id);
    assert.equal((await read()).credential,null);
    assert.deepEqual((await read()).leaderboard,[],"A published failing grade has no certificate and must not enter the leaderboard");
    await t.identity(t.marker,"aal2");
    await t.staffAction("reopen_result", { attempt_id:id,reason:"Recheck the interpretation scoring against the assessed work." });
    const passed = await t.staffAction("grade_external",grade);
    assert.equal(passed.total,70);
    assert.equal(passed.passed,true);
    await assert.rejects(t.staffAction("grade_external",grade), /awaiting grading/);
    const staffRead = await t.staffAction("read");
    assert.equal(staffRead.attempts[0].external_review.review_notes,grade.review_notes);
    await t.identity(l.id);
    const published = await read();
    assert.equal(published.exam.mcq_marks,54);
    assert.equal(published.exam.operation_marks,16);
    assert.equal(published.exam.total_marks,70);
    assert.equal(published.credential.status,"valid");
    assert.match(published.credential.document_number,/^SSG-PBI-/);
    assert.notEqual(academicRevision(pending),academicRevision(published));
    assert.equal(academicRevision(published),academicRevision({...published,leaderboard:[]}));
    const resumed = await t.exam("state");
    assert.equal(resumed.attempt.deadline,started.attempt.deadline);
    assert.equal(resumed.attempt.operation_uploaded,false,"An external review must not fabricate an upload");
    assert.equal(resumed.result.total_marks,70);
    const other = await t.learner("Another Course Learner");
    assert.notEqual(other.id,l.id);
    const otherView = await read();
    assert.equal(otherView.exam,null);
    assert.equal(otherView.credential,null);
    assert.deepEqual(otherView.leaderboard,[{name:"Learner With External Review",marks:70}]);
    assert.equal(JSON.stringify(otherView).includes("review_notes"),false);
    await assert.rejects(t.db.query("select * from ssg_private.exam_external_reviews"),/permission/);
    await t.db.exec("reset role;set role anon");
    const verified = await t.rpc("ssg_verify_course_credential", { p_secret:"test-server-secret",
      p_bucket:"c".repeat(64),p_value:published.credential.document_number });
    assert.equal(verified.status,"valid");
    assert.equal(verified.name,"Learner With External Review");
    assert.equal("score" in verified,false);
    await t.learner("Incomplete Registration",false);
    await assert.rejects(read(), /Course access/);
    await t.identity(t.marker,"aal2");
    await t.staffAction("reopen_result", { attempt_id:id,reason:"A further staff check is needed before republishing this grade." });
    await t.identity(l.id);
    const reopened = await read();
    assert.equal(reopened.credential.status,"revoked");
    assert.deepEqual(reopened.leaderboard,[]);
    await t.db.exec("reset role;set role anon");
    await assert.rejects(read(),/permission/);
  } finally { await t.db.close(); }
});
