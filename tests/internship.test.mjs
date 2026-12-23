import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { courseTestDb } from "./support/course-db.mjs";
import { internshipFileMime } from "../lib/internship-model.ts";

test("internship execution: four weeks, isolation, review, credentials, date gates and optional work", async () => {
  const t = await courseTestDb();
  const { db, identity, staff, user } = t;
  try {
    await db.exec("reset role");
    await db.exec(
      await fs.readFile("tests/support/internship-existing-schema.sql", "utf8"),
    );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261223204312_internship_execution.sql",
        "utf8",
      ),
    );
    const call = (a, d = {}) =>
      t.rpc("ssg_internship", { p_action: a, p_data: d });
    const student = await user("student"),
      other = await user("student");
    await db.exec("reset role");
    const domain = (
      await db.query(
        "insert into public.internship_domains(slug,title,category,summary,duration,delivery) values('test-domain','Test Domain','Test','Isolated classroom test','Four weeks','Virtual') returning id",
      )
    ).rows[0].id;
    const cohort = (
      await db.query(
        "insert into public.batches(code,starts_at,ends_at,opens_at,closes_at) values('TEST-INTERNSHIP',now()-interval '30 days',now()-interval '1 day',now()-interval '40 days',now()-interval '31 days') returning id",
      )
    ).rows[0].id;
    const eid = (
      await db.query(
        "insert into public.enrollments(user_id,batch_id,domain_id,status) values($1,$2,$3,'active') returning id",
        [student, cohort, domain],
      )
    ).rows[0].id;
    await identity(student);
    assert.equal((await call("state", { enrollment: eid })).status, "ok");
    await identity(other);
    assert.equal((await call("state", { enrollment: eid })).status, "denied");
    await identity(staff);
    assert.equal((await call("staff_state")).status, "denied");
    await identity(staff, "aal2");
    const task = [
      {
        id: "build",
        title: "Build and validate",
        instructions:
          "Complete the provided classroom task and document execution.",
        required: true,
        required_fields: ["explanation", "methodology", "results"],
      },
    ];
    for (let week = 1; week <= 4; week++)
      assert.equal(
        (
          await call("config_week", {
            batch: cohort,
            domain,
            week,
            title: `Week ${week}`,
            due: new Date(Date.now() + 86400000).toISOString(),
            tasks: task,
            published: true,
            late_allowed: false,
          })
        ).status,
        "ok",
      );
    await identity(student);
    let state = await call("state", { enrollment: eid });
    assert.equal(state.weeks.length, 4);
    assert.equal(state.eligibility.weeks_approved, 0);
    for (const week of state.weeks) {
      assert.equal(
        (
          await call("submit", {
            enrollment: eid,
            id: week.id,
            evidence: {},
            originality: true,
          })
        ).status,
        "evidence_required",
      );
      const evidence = {
        build: {
          ready: true,
          explanation: "Completed build",
          methodology: "Used classroom inputs",
          results: "Checked outputs",
        },
      };
      assert.equal(
        (await call("draft", { enrollment: eid, id: week.id, evidence }))
          .status,
        "ok",
      );
      assert.equal(
        (
          await call("submit", {
            enrollment: eid,
            id: week.id,
            evidence,
            originality: false,
          })
        ).status,
        "declaration_required",
      );
      const submitted = await call("submit", {
        enrollment: eid,
        id: week.id,
        evidence,
        originality: true,
      });
      assert.equal(submitted.status, "ok");
      assert.equal(
        (
          await call("submit", {
            enrollment: eid,
            id: week.id,
            evidence,
            originality: true,
          })
        ).status,
        "locked",
      );
      await identity(other);
      assert.equal(
        (
          await call("review", {
            id: submitted.id,
            decision: "approved",
            feedback: "All required evidence checked",
          })
        ).status,
        "denied",
      );
      await identity(staff, "aal2");
      assert.equal(
        (
          await call("review", {
            id: submitted.id,
            decision: "revision_required",
            feedback: "Explain the validation",
          })
        ).status,
        "ok",
      );
      await identity(student);
      const resubmit = await call("submit", {
        enrollment: eid,
        id: week.id,
        evidence,
        originality: true,
      });
      assert.equal(resubmit.status, "ok");
      assert.notEqual(resubmit.id, submitted.id);
      await identity(staff, "aal2");
      assert.equal(
        (
          await call("review", {
            id: submitted.id,
            decision: "approved",
            feedback: "Stale review",
          })
        ).status,
        "locked",
      );
      assert.equal(
        (
          await call("review", {
            id: resubmit.id,
            decision: "approved",
            feedback: "Reviewed execution evidence",
          })
        ).status,
        "ok",
      );
      await identity(student);
    }
    state = await call("state", { enrollment: eid });
    assert.equal(state.eligibility.weeks_approved, 4);
    assert.equal(state.eligibility.eligible, false);
    assert.equal(
      (await call("complete", { enrollment: eid })).status,
      "requirements",
    );
    assert.equal(
      (
        await call("meeting", {
          enrollment: eid,
          preferred_at: new Date(Date.now() + 23 * 3600000).toISOString(),
        })
      ).status,
      "advance_notice",
    );
    const meeting = {
      enrollment: eid,
      key: randomUUID(),
      week: 1,
      task: "Build task",
      subject: "Validation help",
      problem: "Unexpected output",
      tried: "Checked source data",
      encountered_issue: true,
      issue: "Totals differ",
      expected: "Consistent total",
      actual: "Different total",
      preferred_at: new Date(Date.now() + 25 * 3600000).toISOString(),
    };
    assert.equal((await call("meeting", meeting)).status, "ok");
    assert.equal((await call("meeting", meeting)).status, "ok");
    assert.equal(
      (
        await call("reserve_file", {
          enrollment: eid,
          name: "../bad.exe",
          mime: "application/octet-stream",
          size: 100,
        })
      ).status,
      "invalid_file",
    );
    const file = await call("reserve_file", {
      enrollment: eid,
      name: "certificate.pdf",
      mime: "application/pdf",
      size: 100,
    });
    assert.equal(file.status, "ok");
    assert.equal(
      (
        await call("finish_file", {
          id: file.id,
          server_secret: "test-server-secret",
        })
      ).status,
      "incomplete_upload",
    );
    await identity(other);
    assert.equal((await call("file", { id: file.id })).status, "denied");
    await assert.rejects(
      db.query("select * from public.internship_credentials"),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "insert into storage.objects(bucket_id,name,metadata) values('internship-evidence',$1,'{}')",
        [file.path],
      ),
      /row-level security/,
    );
    await db.exec("reset role");
    await db.query(
      "insert into storage.objects(bucket_id,name,metadata) values('internship-evidence',$1,$2)",
      [file.path, JSON.stringify({ size: 100, mimetype: "application/pdf" })],
    );
    await identity(student);
    assert.equal(
      (
        await call("finish_file", {
          id: file.id,
          server_secret: "test-server-secret",
        })
      ).status,
      "ok",
    );
    for (let i = 0; i < 3; i++) {
      await identity(staff, "aal2");
      const option = await call("config_option", {
        domain,
        title: "Classroom credential " + i,
        issuer: "Test issuer",
        url: "https://example.invalid/course/" + i,
        active: true,
      });
      assert.equal(option.status, "ok");
      await identity(student);
      const credentialFile = await call("reserve_file", {
        enrollment: eid,
        name: "credential-" + i + ".pdf",
        mime: "application/pdf",
        size: 100,
      });
      await db.exec("reset role");
      await db.query(
        "insert into storage.objects(bucket_id,name,metadata) values('internship-evidence',$1,$2)",
        [
          credentialFile.path,
          JSON.stringify({ size: 100, mimetype: "application/pdf" }),
        ],
      );
      await identity(student);
      await call("finish_file", {
        id: credentialFile.id,
        server_secret: "test-server-secret",
      });
      const evidence = await call("credential", {
        enrollment: eid,
        id: option.id,
        file_id: credentialFile.id,
        learner_name: "Test Student",
        completed_on: "2026-01-01",
      });
      assert.equal(evidence.status, "ok");
      await identity(staff, "aal2");
      assert.equal(
        (
          await call("review_credential", {
            id: evidence.id,
            decision: "verified",
            feedback: "Name, title and evidence verified",
          })
        ).status,
        "ok",
      );
    }
    await identity(student);
    state = await call("state", { enrollment: eid });
    assert.equal(state.eligibility.credentials_verified, 3);
    assert.equal(state.eligibility.progress, 100);
    assert.equal(state.eligibility.eligible, false);
    assert.ok(state.eligibility.reasons.some((x) => x.includes("2027")));
    await identity(staff, "aal2");
    const opportunity = await call("config_opportunity", {
      title: "Test paid work",
      description: "Test-only work opportunity",
      skills: "Documentation",
      deliverables: "One reviewed guide",
      apply_by: new Date(Date.now() + 86400000).toISOString(),
      work_by: new Date(Date.now() + 172800000).toISOString(),
      compensation: "INR 100 after approval",
      eligibility: "Active interns",
      positions: 1,
      published: true,
    });
    assert.equal(opportunity.status, "ok");
    await identity(student);
    assert.equal(
      (
        await call("apply", {
          enrollment: eid,
          id: opportunity.id,
          reason: "Interested in documenting",
          skills: "Technical writing",
          availability: "Two hours weekly",
        })
      ).status,
      "ok",
    );
    state = await call("state", { enrollment: eid });
    const application = state.contributions[0];
    assert.equal(application.status, "applied");
    await identity(staff, "aal2");
    for (const decision of ["accepted", "assigned"])
      assert.equal(
        (
          await call("contribution_review", {
            id: application.id,
            decision,
            feedback: "Agreed published terms",
          })
        ).status,
        "ok",
      );
    await identity(student);
    assert.equal(
      (
        await call("contribution_submit", {
          enrollment: eid,
          id: application.id,
          deliverable: "Completed document: https://example.invalid/work",
        })
      ).status,
      "ok",
    );
    await identity(staff, "aal2");
    assert.equal(
      (
        await call("contribution_review", {
          id: application.id,
          decision: "approved",
          feedback: "Deliverable checked",
        })
      ).status,
      "ok",
    );
    assert.equal(
      (
        await call("contribution_review", {
          id: application.id,
          decision: "paid",
          feedback: "Payment completed",
        })
      ).status,
      "payment_proof_required",
    );
    assert.equal(
      (
        await call("contribution_review", {
          id: application.id,
          decision: "paid",
          feedback: "Payment recorded with evidence",
          payment_reference: "TEST-ONLY-REFERENCE",
        })
      ).status,
      "ok",
    );
    for (const kind of [
      "internship_completion",
      "internship_appreciation",
      "internship_recommendation",
    ])
      assert.equal(
        (
          await call("config_template", {
            kind,
            version: "test-1",
            signatory: "Test-only authorized reviewer",
            body: "This test document acknowledges {name} for verified internship completion in {domain}.",
          })
        ).status,
        "ok",
      );
    await identity(student);
    assert.equal(
      (await call("complete", { enrollment: eid })).status,
      "requirements",
    );
    await db.exec(
      "reset role; create or replace function ssg_private.internship_clock() returns timestamptz language sql stable as $$select '2027-03-01T00:00:00+05:30'::timestamptz$$;",
    );
    await identity(student);
    state = await call("state", { enrollment: eid });
    assert.equal(state.eligibility.eligible, true);
    const completion = await call("complete", { enrollment: eid }),
      duplicate = await call("complete", { enrollment: eid });
    assert.equal(completion.status, "ok");
    assert.equal(duplicate.application, completion.application);
    let docs = (await call("completion_files", { enrollment: eid })).documents;
    assert.equal(docs.length, 3);
    assert.equal(new Set(docs.map((d) => d.document_number)).size, 3);
    assert.equal(
      (
        await call("publish_document", {
          enrollment: eid,
          id: docs[0].id,
          sha256: "a".repeat(64),
        })
      ).status,
      "requirements",
    );
    for (const doc of docs) {
      await db.exec("reset role");
      await db.query(
        "insert into storage.objects(bucket_id,name,metadata) values('internship-documents',$1,'{}')",
        [eid + "/" + doc.id + ".pdf"],
      );
      await identity(student);
      assert.equal(
        (
          await call("publish_document", {
            enrollment: eid,
            id: doc.id,
            sha256: "a".repeat(64),
            server_secret: "test-server-secret",
          })
        ).status,
        "ok",
      );
    }
    docs = (await call("completion_files", { enrollment: eid })).documents;
    assert.ok(docs.every((d) => d.status === "valid"));
    await db.exec("reset role;set role anon");
    const verification = await t.rpc("ssg_gateway", {
      p_secret: "test-server-secret",
      p_bucket: "v".repeat(64),
      p_action: "verify",
      p_data: { value: docs[0].verification_token },
    });
    assert.equal(verification.status, "valid");
    assert.equal(verification.name, "Test Staff");
    assert.equal(verification.email, undefined);
    assert.equal(verification.grades, undefined);
    await identity(other);
    assert.equal(
      (await call("document", { enrollment: eid, id: docs[0].id })).status,
      "denied",
    );
    await identity(staff, "aal2");
    assert.equal(
      (
        await call("config_reissue", {
          enrollment: eid,
          name: "Corrected Test Name",
          reason: "Owner-authorized spelling correction",
        })
      ).status,
      "ok",
    );
    await identity(student);
    await call("complete", { enrollment: eid });
    const corrected = (await call("completion_files", { enrollment: eid }))
      .documents;
    assert.equal(corrected.length, 3);
    assert.ok(
      corrected.every(
        (d) => d.recipient_display_name === "Corrected Test Name",
      ),
    );
  } finally {
    await db.close();
  }
});
test("internship file formats and limits", () => {
  assert.equal(
    internshipFileMime("model.step", 100),
    "application/octet-stream",
  );
  assert.equal(internshipFileMime("source.py", 100), "text/plain");
  assert.equal(internshipFileMime("malware.exe", 100), null);
  assert.equal(internshipFileMime("report.pdf", 52428801), null);
});
