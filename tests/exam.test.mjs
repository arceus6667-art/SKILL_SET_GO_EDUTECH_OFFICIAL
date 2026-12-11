import { test } from "node:test";
import assert from "node:assert/strict";
import { courseTestDb } from "./support/course-db.mjs";
import {
  indiaSchedule,
  indiaTime,
  remainingSeconds,
} from "../lib/exam-model.ts";
import { courseProgress } from "../lib/course-model.ts";
test("India scheduling and countdown keep server deadlines fixed", () => {
  assert.equal(indiaSchedule("2026-12-15T10:00"), "2026-12-15T04:30:00.000Z");
  assert.equal(indiaSchedule("2026-02-30T10:00"), null);
  assert.match(indiaTime("2026-12-15T04:30:00Z"), /10:00/);
  assert.equal(
    remainingSeconds(
      "2026-12-15T06:30:00Z",
      Date.parse("2026-12-15T04:30:00Z"),
      60000,
    ),
    7140,
  );
});
test("Assessment migration, prerequisites, resume, answer secrecy and question snapshots", async () => {
  const t = await courseTestDb();
  try {
    const l = await t.learner();
    await assert.rejects(t.exam("start"), /approved/);
    await assert.rejects(
      t.rpc("ssg_course_credential", { p_issue: true }),
      /requirement/,
    );
    await t.approveAll(l);
    await assert.rejects(t.exam("start"), /No assessment/i);
    await t.identity(t.staff, "aal2");
    await t.staffAction("schedule", {
      title: "Test window",
      opens_at: new Date(Date.now() - 60000).toISOString(),
      last_start_at: new Date(Date.now() + 60000).toISOString(),
      published: true,
    });
    await t.identity(l.id);
    const state = await t.exam("start"),
      again = await t.exam("start");
    assert.equal(state.attempt.id, again.attempt.id);
    assert.equal(state.attempt.deadline, again.attempt.deadline);
    assert.equal(
      Date.parse(state.attempt.deadline) - Date.parse(state.attempt.started_at),
      7200000,
    );
    assert.equal(state.attempt.questions.length, 30);
    assert.equal(JSON.stringify(state).includes("correct_answer"), false);
    const saved = await t.exam("answer", {
      attempt_id: state.attempt.id,
      position: 1,
      answer: 2,
      revision: 0,
    });
    assert.equal(saved.revision, 1);
    const conflict = await t.exam("answer", {
      attempt_id: state.attempt.id,
      position: 1,
      answer: 3,
      revision: 0,
    });
    assert.equal(conflict.conflict, true);
    assert.equal((await t.exam("state")).attempt.answers[0].answer, 2);
    await t.identity(t.staff, "aal2");
    const bank = (await t.staffAction("read")).bank[0];
    await t.staffAction("question", {
      id: bank.id,
      prompt: "An edited bank question does not alter running snapshots.",
      choices: bank.choices,
      correct_answer: bank.correct_answer,
      active: true,
    });
    await t.identity(l.id);
    assert.deepEqual(
      (await t.exam("state")).attempt.questions,
      state.attempt.questions,
    );
    const other = await t.learner("Another Learner");
    assert.notEqual(other.id, l.id);
    await assert.rejects(
      t.exam("answer", {
        attempt_id: state.attempt.id,
        position: 1,
        answer: 0,
        revision: 0,
      }),
      /Resume/,
    );
    await assert.rejects(
      t.db.query("select * from ssg_private.exam_attempt_questions"),
      /permission/,
    );
    await assert.rejects(t.staffAction("read"), /staff/);
    await t.identity(l.id);
    await t.exam("submit", { attempt_id: state.attempt.id });
    const result = await t.exam("state");
    assert.equal(result.attempt.status, "under_review");
    assert.equal(result.result, undefined);
    assert.equal(
      (
        await t.exam("answer", {
          attempt_id: state.attempt.id,
          position: 2,
          answer: 0,
          revision: 0,
        })
      ).closed,
      true,
    );
    await assert.rejects(t.exam("start"), /retake/);
  } finally {
    await t.db.close();
  }
});

test("69 fails, 70 passes, authorized retakes, private grades and one retry-safe credential", async () => {
  const t = await courseTestDb();
  try {
    const l = await t.learner();
    await t.approveAll(l);
    await t.identity(t.staff, "aal2");
    await t.staffAction("schedule", {
      title: "Grading boundary window",
      opens_at: new Date(Date.now() - 60000).toISOString(),
      last_start_at: new Date(Date.now() + 3600000).toISOString(),
      published: true,
    });
    async function attempt() {
      await t.identity(l.id);
      const state = await t.exam("start"),
        id = state.attempt.id;
      await t.db.exec("reset role");
      const keys = (
        await t.db.query(
          "select position,correct_answer from ssg_private.exam_attempt_questions where attempt_id=$1 order by position",
          [id],
        )
      ).rows;
      await t.identity(l.id);
      for (let i = 0; i < keys.length; i++)
        await t.exam("answer", {
          attempt_id: id,
          position: keys[i].position,
          answer:
            i < 20 ? keys[i].correct_answer : (keys[i].correct_answer + 1) % 4,
          revision: 0,
        });
      await t.exam("observation", {
        attempt_id: id,
        observation:
          "Weighted attendance is lower in the selected department for this month.",
        revision: 0,
      });
      const upload = await t.exam("prepare_upload", {
        attempt_id: id,
        file_name: "Attendance-Dashboard.pbix",
        byte_size: 100,
      });
      await t.db.query(
        "insert into storage.objects(bucket_id,name,metadata) values('course-exam-operations',$1,$2)",
        [
          upload.object_path,
          JSON.stringify({ size: 100, mimetype: "application/octet-stream" }),
        ],
      );
      await assert.rejects(
        t.rpc("ssg_exam_verify_upload", {
          p_ticket: upload.id,
          p_secret: "wrong",
        }),
        /verification/,
      );
      await t.rpc("ssg_exam_verify_upload", {
        p_ticket: upload.id,
        p_secret: "test-server-secret",
      });
      await t.exam("submit", { attempt_id: id });
      assert.equal((await t.exam("state")).result, undefined);
      assert.equal(
        (
          await t.db.query(
            "select score,mcq_marks from public.course_exam_results where enrollment_id=$1",
            [l.enrollment.id],
          )
        ).rows[0].score,
        null,
      );
      return id;
    }
    const first = await attempt();
    await t.identity(t.marker, "aal2");
    assert.deepEqual((await t.staffAction("read")).bank, []);
    assert.equal(
      (
        await t.staffAction("grade", {
          attempt_id: first,
          model: 8,
          metric: 8,
          visuals: 10,
          interpretation: 3,
          feedback: "One more mark is needed for a pass.",
        })
      ).total,
      69,
    );
    await t.identity(l.id);
    assert.equal((await t.exam("state")).result.passed, false);
    await assert.rejects(
      t.rpc("ssg_course_credential", { p_issue: true }),
      /requirement/,
    );
    await assert.rejects(
      t.staffAction("retake", {
        enrollment_id: l.enrollment.id,
        reason: "A staff-approved retry for this learner.",
      }),
      /staff/,
    );
    await t.identity(t.marker);
    await assert.rejects(
      t.staffAction("retake", {
        enrollment_id: l.enrollment.id,
        reason: "A staff-approved retry for this learner.",
      }),
      /staff/,
    );
    await t.identity(t.marker, "aal2");
    await t.staffAction("retake", {
      enrollment_id: l.enrollment.id,
      reason: "Allow another scheduled assessment after feedback.",
    });
    const second = await attempt();
    assert.notEqual(first, second);
    await t.identity(t.marker, "aal2");
    const passed = await t.staffAction("grade", {
      attempt_id: second,
      model: 8,
      metric: 8,
      visuals: 10,
      interpretation: 4,
      feedback: "The dashboard meets the passing standard.",
    });
    assert.equal(passed.total, 70);
    assert.equal(passed.passed, true);
    await t.identity(l.id);
    const result = await t.exam("state");
    assert.equal(result.result.total_marks, 70);
    const evidence = (
        await t.db.query(
          "select slot,status from public.course_evidence where enrollment_id=$1",
          [l.enrollment.id],
        )
      ).rows,
      record = (
        await t.db.query(
          "select status,passed_at from public.course_exam_results where enrollment_id=$1",
          [l.enrollment.id],
        )
      ).rows[0];
    assert.equal(courseProgress(evidence, record).percent, 100);
    assert.equal(
      (await t.rpc("ssg_course_store", { p_action: "state", p_data: {} }))
        .purchases.length,
      0,
      "Academic completion and certificate eligibility need no purchase",
    );
    const credential = await t.rpc("ssg_course_credential", { p_issue: true }),
      again = await t.rpc("ssg_course_credential", { p_issue: true });
    assert.equal(credential.document_number, again.document_number);
    assert.equal(credential.issued_at, again.issued_at);
    assert.equal(credential.certificate_name, "पर्थ शुक्ला");
    assert.equal(
      (
        await t.db.query(
          "select count(*)::int n from public.course_credentials",
        )
      ).rows[0].n,
      1,
    );
    await t.db.exec("reset role");
    await t.db.exec("set role anon");
    const verified = await t.rpc("ssg_verify_course_credential", {
      p_secret: "test-server-secret",
      p_bucket: "a".repeat(64),
      p_value: credential.verification_token,
    });
    assert.equal(verified.status, "valid");
    assert.equal(verified.estimated_hours, 28);
    for (const key of [
      "email",
      "score",
      "mcq_marks",
      "operation_path",
      "enrollment_id",
      "user_id",
    ])
      assert.equal(key in verified, false);
    await t.identity(t.marker, "aal2");
    await t.staffAction("reopen_result", {
      attempt_id: second,
      reason: "Recheck the interpretation against the report evidence.",
    });
    await t.identity(l.id);
    assert.equal(
      (await t.rpc("ssg_course_credential", { p_issue: false })).status,
      "revoked",
    );
    assert.equal((await t.exam("state")).result, undefined);
  } finally {
    await t.db.close();
  }
});

test("Server timeout finalizes saved answers and on-time uploads while rejecting late edits/files", async () => {
  const t = await courseTestDb();
  try {
    const l = await t.learner("Timeout Learner");
    await t.approveAll(l);
    await t.identity(t.staff, "aal2");
    await t.staffAction("schedule", {
      title: "Timeout test",
      opens_at: new Date(Date.now() - 60000).toISOString(),
      last_start_at: new Date(Date.now() + 3600000).toISOString(),
      published: true,
    });
    await t.identity(l.id);
    const state = await t.exam("start"),
      id = state.attempt.id;
    await t.exam("answer", {
      attempt_id: id,
      position: 1,
      answer: 0,
      revision: 0,
    });
    await t.exam("observation", {
      attempt_id: id,
      observation: "An observation saved before the deadline.",
      revision: 0,
    });
    const ontime = await t.exam("prepare_upload", {
        attempt_id: id,
        file_name: "on-time.pbix",
        byte_size: 100,
      }),
      late = await t.exam("prepare_upload", {
        attempt_id: id,
        file_name: "late.pbix",
        byte_size: 100,
      });
    await t.db.exec("reset role");
    await t.db.query(
      "update ssg_private.exam_attempts set started_at=statement_timestamp()-interval '121 minutes',deadline=statement_timestamp()-interval '1 minute' where id=$1",
      [id],
    );
    await t.db.query(
      "insert into storage.objects(bucket_id,name,metadata,created_at) select 'course-exam-operations',$1,$2,deadline-interval '1 second' from ssg_private.exam_attempts where id=$3",
      [
        ontime.object_path,
        JSON.stringify({ size: 100, mimetype: "application/octet-stream" }),
        id,
      ],
    );
    await t.db.query(
      "insert into storage.objects(bucket_id,name,metadata) values('course-exam-operations',$1,$2)",
      [
        late.object_path,
        JSON.stringify({ size: 100, mimetype: "application/octet-stream" }),
      ],
    );
    assert.equal(
      (await t.db.query("select ssg_private.exam_expire() n")).rows[0].n,
      1,
    );
    assert.equal(
      (await t.db.query("select ssg_private.exam_expire() n")).rows[0].n,
      0,
    );
    await t.identity(l.id);
    const expired = await t.exam("state");
    assert.equal(expired.attempt.status, "under_review");
    assert.equal(expired.attempt.timed_out, true);
    assert.equal(expired.attempt.answers.length, 1);
    assert.equal(expired.attempt.operation_file_name, "on-time.pbix");
    assert.equal(expired.attempt.operation_verified, false);
    assert.equal(
      (
        await t.exam("answer", {
          attempt_id: id,
          position: 2,
          answer: 1,
          revision: 0,
        })
      ).closed,
      true,
    );
    assert.equal((await t.exam("state")).attempt.answers.length, 1);
    await assert.rejects(
      t.rpc("ssg_exam_verify_upload", {
        p_ticket: late.id,
        p_secret: "test-server-secret",
      }),
      /session/,
    );
    await t.rpc("ssg_exam_verify_upload", {
      p_ticket: ontime.id,
      p_secret: "test-server-secret",
    });
    assert.equal((await t.exam("state")).attempt.operation_verified, true);
    const missing = await t.learner("Missing Operation Learner");
    await t.approveAll(missing);
    const noFile = await t.exam("start");
    await t.exam("submit", { attempt_id: noFile.attempt.id });
    await t.identity(t.marker, "aal2");
    await assert.rejects(
      t.staffAction("grade", {
        attempt_id: noFile.attempt.id,
        model: 10,
        metric: 10,
        visuals: 15,
        interpretation: 5,
      }),
      /incomplete/,
    );
    const failed = await t.staffAction("grade", {
      attempt_id: noFile.attempt.id,
      finalize_incomplete: true,
      feedback: "No dashboard operation was submitted.",
    });
    assert.equal(failed.passed, false);
    assert.equal(failed.total, 0);
    await t.identity(missing.id);
    await assert.rejects(
      t.rpc("ssg_course_credential", { p_issue: true }),
      /requirement/,
    );
  } finally {
    await t.db.close();
  }
});
