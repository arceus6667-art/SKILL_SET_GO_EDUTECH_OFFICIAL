import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";
import { courseProgress, certificateName } from "../lib/course-model.ts";
const migration =
  "supabase/migrations/20261226194453_course_approval_policy_profile_gate.sql";
test("Automatic course acceptance, manual mode, bulk history, profile correction and real immediate MCQ score", async () => {
  const t = await courseTestDb();
  const { db, identity, staff, marker, rpc, action, exam, staffAction } = t;
  try {
    const learner = await t.learner("Policy Test Learner"),
      other = await t.learner("Manual Test Learner");
    async function upload(l, slot) {
      await identity(l.id);
      const mime = slot.startsWith("external")
        ? "application/pdf"
        : "application/octet-stream";
      const ticket = await action("prepare_upload", {
        slot,
        file_name: slot + (slot.startsWith("external") ? ".pdf" : ".pbix"),
        byte_size: 100,
        mime_type: mime,
        dax_query: 'EVALUATE ROW("Total",196)',
        validation_note: "Checked the expected headcount total.",
        findings: "1. A supported finding. 2. A second supported finding.",
      });
      await db.exec("reset role");
      await db.query(
        "insert into storage.objects(bucket_id,name,metadata) values('course-evidence',$1,$2)",
        [ticket.object_path, JSON.stringify({ size: 100, mimetype: mime })],
      );
      await identity(l.id);
      return rpc("ssg_course_finish", {
        p_ticket: ticket.id,
        p_secret: "test-server-secret",
      });
    }
    await upload(learner, "external_1");
    await db.exec("reset role");
    await db.exec(await fs.readFile(migration, "utf8"));
    let rows = (
      await db.query(
        "select * from public.course_evidence where enrollment_id=$1",
        [learner.enrollment.id],
      )
    ).rows;
    assert.equal(rows[0].status, "approved");
    assert.equal(rows[0].approval_method, "bulk_policy");
    assert.equal(
      (await db.query("select approval_mode from public.course_configuration"))
        .rows[0].approval_mode,
      "automatic",
    );
    for (const slot of [
      "external_2",
      "practical_1",
      "practical_2",
      "practical_3",
    ]) {
      const result = await upload(learner, slot);
      assert.equal(result.status, "approved");
      assert.equal(result.approval_method, "automatic");
    }
    rows = (
      await db.query(
        "select * from public.course_evidence where enrollment_id=$1",
        [learner.enrollment.id],
      )
    ).rows;
    assert.equal(courseProgress(rows, null).percent, 75);
    await db.exec("reset role");
    const reviews = (
      await db.query(
        "select * from public.course_reviews where submission_id in(select id from public.course_submission_versions where enrollment_id=$1)",
        [learner.enrollment.id],
      )
    ).rows;
    assert.equal(reviews.length, 5);
    assert.ok(reviews.every((r) => r.checklist.manual_verification === false));
    await identity(learner.id);
    await assert.rejects(
      rpc("ssg_course_approval_admin", { p_data: { action: "approve_all" } }),
      /Administrator/,
    );
    await identity(marker, "aal2");
    await assert.rejects(
      rpc("ssg_course_approval_admin", {
        p_data: { action: "set_mode", mode: "manual" },
      }),
      /Administrator/,
    );
    await identity(staff);
    await assert.rejects(
      rpc("ssg_course_approval_admin", { p_data: { action: "approve_all" } }),
      /Administrator/,
    );
    await identity(staff, "aal2");
    await rpc("ssg_course_approval_admin", {
      p_data: { action: "set_mode", mode: "manual" },
    });
    assert.equal((await upload(other, "external_1")).status, "pending_review");
    await identity(staff, "aal2");
    assert.equal(
      (
        await rpc("ssg_course_approval_admin", {
          p_data: { action: "approve_all" },
        })
      ).accepted,
      1,
    );
    assert.equal(
      (
        await rpc("ssg_course_approval_admin", {
          p_data: { action: "approve_all" },
        })
      ).accepted,
      0,
    );
    await upload(other, "external_2");
    await identity(staff, "aal2");
    assert.equal(
      (
        await rpc("ssg_course_approval_admin", {
          p_data: { action: "set_mode", mode: "automatic" },
        })
      ).accepted,
      1,
    );
    // A legacy placeholder name never opens the portal, even with an old completion timestamp.
    await db.exec("reset role");
    await db.query(
      "update public.course_enrollments set certificate_name='Pending' where id=$1",
      [other.enrollment.id],
    );
    await identity(other.id);
    let registration = await rpc("ssg_course_registration", {
      p_action: "state",
      p_data: {},
    });
    assert.equal(registration.completed, false);
    assert.equal((await action("enroll")).id, other.enrollment.id);
    await assert.rejects(exam("state"), /access|enrollment/i);
    const corrected = {
      name: "Corrected Learner",
      phone: "9876543210",
      country: "India",
      institution: "Test College",
      degree: "BSc",
      specialization: "Analytics",
      academic_year: "2026",
      linkedin: "",
      accepted: true,
      policy_ids: registration.policies.map((p) => p.id),
    };
    await assert.rejects(
      rpc("ssg_course_registration", {
        p_action: "complete",
        p_data: corrected,
      }),
      /confirm/i,
    );
    await rpc("ssg_course_registration", {
      p_action: "complete",
      p_data: { ...corrected, name_confirmed: true },
    });
    assert.equal(
      (await rpc("ssg_course_registration", { p_action: "state", p_data: {} }))
        .completed,
      true,
    );
    // Objective score stays exactly what the answers earned; missing dashboard stays missing.
    await db.exec("reset role");
    await db.query(
      "insert into public.course_datasets(course_id,classroom_path,original_path,classroom_sha256,original_sha256,description,approved_at,approved_by) values($1,'classroom/test.xlsx','staff/test.xlsx','test','test','Classroom',now(),$2)",
      [learner.enrollment.course_id, staff],
    );
    await identity(staff, "aal2");
    await staffAction("schedule", {
      title: "Policy exam test",
      opens_at: new Date(Date.now() - 60000).toISOString(),
      last_start_at: "infinity",
      published: true,
    });
    await identity(learner.id);
    const started = await exam("start");
    const id = started.attempt.id;
    for (let position = 1; position <= 30; position++)
      await exam("answer", {
        attempt_id: id,
        position,
        answer: 0,
        revision: 1,
      });
    const result = await exam("submit", { attempt_id: id });
    assert.ok(result.attempt.mcq_marks >= 0 && result.attempt.mcq_marks <= 60);
    assert.equal(result.attempt.dashboard_status, "not_submitted");
    assert.equal(result.result, undefined);
    const academic=await rpc("ssg_course_academic_status",{});assert.equal(academic.submissions.length,5);assert.equal(academic.exam.mcq_marks,result.attempt.mcq_marks);
    await db.exec("reset role");
    const saved = (
      await db.query(
        "select mcq_marks,total_marks from ssg_private.exam_attempts where id=$1",
        [id],
      )
    ).rows[0];
    assert.equal(result.attempt.mcq_marks, saved.mcq_marks);
    assert.equal(saved.total_marks, null);
    assert.equal(
      (await db.query("select count(*)::int n from public.course_credentials"))
        .rows[0].n,
      0,
    );
  } finally {
    await db.close();
  }
});
test("Placeholder names require correction while Unicode official names remain valid", () => {
  for (const name of ["Pending", "name pending", "unknown", "n/a", "student"])
    assert.equal(certificateName(name), null);
  assert.equal(certificateName("पर्थ शुक्ला"), "पर्थ शुक्ला");
});
