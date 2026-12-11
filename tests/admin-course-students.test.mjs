import test from "node:test";
import assert from "node:assert/strict";
import { courseTestDb } from "./support/course-db.mjs";

test("Admin course directory includes every enrollment and all profile fields; totals follow current academic decisions", async()=>{
 const t=await courseTestDb();
 const read=(data={})=>t.rpc("ssg_course_student_directory",{p_query:'',p_status:'all',p_offset:0,p_limit:25,p_summary:false,...data});
 try {
  const a=await t.learner("पर्थ शुक्ला"), b=await t.learner("Pending Learner",false);
  await t.db.exec("reset role");
  await t.db.query("update public.profiles set institution='Institute_%',linkedin='https://www.linkedin.com/in/test-learner/' where id=$1",[a.id]);
  await t.identity(t.staff,"aal2");
  let data=await read();
  assert.deepEqual(data.metrics,{enrolled:2,completed:0});
  assert.equal(data.rows.length,2);
  const learner=data.rows.find(r=>r.user_id===a.id);
  for(const key of ['name','email','phone','country','institution','degree','specialization','academic_year','linkedin','progress','registration_completed_at']) assert.ok(Object.hasOwn(learner,key),key);
  assert.equal(learner.email,`${a.id}@example.invalid`);
  assert.equal(learner.phone,'9876543210');
  assert.equal((await read({p_status:'registration_pending'})).rows[0].user_id,b.id);
  assert.equal((await read({p_query:'Institute_%'})).total,1);
  assert.equal((await read({p_query:'unmatched'})).total,0);
  assert.deepEqual((await read({p_summary:true})).rows,[]);
  assert.equal((await read({p_limit:1})).rows.length,1);
  const first=(await read({p_limit:1})).rows[0].id;
  assert.notEqual((await read({p_limit:1,p_offset:1})).rows[0].id,first);
  for(const [slot,expected] of [['external_1',25],['external_2',50],['practical_1',50],['practical_2',50],['practical_3',75]]) {
   await t.db.exec('reset role');
   await t.db.query("insert into public.course_evidence(enrollment_id,slot,status,object_path) values($1,$2,'approved',$3)",[a.enrollment.id,slot,`admin-test/${slot}`]);
   await t.identity(t.staff,'aal2');
   data=await read({p_query:'पर्थ'});
   assert.equal(data.rows[0].progress,expected);
   assert.equal(data.metrics.completed,0);
  }
  await t.db.exec('reset role');
  await t.db.query(`with s as (
   insert into public.course_exam_schedules(course_id,title,opens_at,last_start_at,created_by)
   values($2,'Directory test fixture',now(),now(),$3) returning id
  ), attempt as (
   insert into ssg_private.exam_attempts(enrollment_id,schedule_id,attempt_no,started_at,deadline,status)
   select $1,s.id,1,now(),now()+interval '120 minutes','finalized' from s returning id
  ) insert into public.course_exam_results(enrollment_id,status,score,dashboard_approved,passed_at,attempt_id,mcq_marks,operation_marks)
   select $1,'passed',70,true,now(),id,40,30 from attempt
   on conflict(enrollment_id) do update set status=excluded.status,score=excluded.score,dashboard_approved=true,passed_at=excluded.passed_at,attempt_id=excluded.attempt_id,mcq_marks=40,operation_marks=30`,[a.enrollment.id,a.enrollment.course_id,t.staff]);
  await t.identity(t.staff,'aal2');
  data=await read({p_status:'completed'});
  assert.equal(data.total,1); assert.equal(data.rows[0].progress,100);
  assert.deepEqual(data.metrics,{enrolled:2,completed:1});
  assert.equal((await read({p_query:'Pending'})).metrics.completed,1);
  await t.db.exec('reset role');
  await t.db.query("update public.course_evidence set status='changes_requested' where enrollment_id=$1 and slot='practical_2'",[a.enrollment.id]);
  await t.identity(t.staff,'aal2');
  assert.equal((await read()).metrics.completed,0);
 } finally {await t.db.close();}
});

test("Student directory denies learners, reviewers, anonymous callers and admins without MFA",async()=>{
 const t=await courseTestDb(); const read=()=>t.rpc('ssg_course_student_directory',{});
 try {
  const learner=await t.learner('Private Learner');
  await assert.rejects(read(),/administrator/);
  await t.identity(t.staff,'aal1'); await assert.rejects(read(),/administrator/);
  const reviewer=await t.user('reviewer');
  await t.identity(reviewer,'aal2'); await assert.rejects(read(),/administrator/);
  await t.db.exec('reset role;set role anon'); await assert.rejects(read(),/permission denied/);
  await t.identity(t.staff,'aal2'); assert.equal((await read()).rows[0].user_id,learner.id);
 } finally {await t.db.close();}
});
