import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { courseProgress } from "../lib/course-model.ts";
import { courseFileType, validFileHeader } from "../lib/course-files.ts";
import { taskChecks } from "../lib/course-tasks.ts";

test("Course files restrict format, size and filenames; exam dashboard stays separate", () => {
  assert.equal(
    courseFileType("external_1", "certificate.png", 100),
    "image/png",
  );
  assert.equal(
    courseFileType("external_2", "certificate.jpeg", 100),
    "image/jpeg",
  );
  assert.equal(
    courseFileType("external_1", "certificate.pdf", 11 * 1024 * 1024),
    null,
  );
  assert.equal(
    courseFileType("practical_1", "assignment.pbix", 49 * 1024 * 1024),
    "application/octet-stream",
  );
  for (const [slot, name, size] of [
    ["exam_dashboard", "exam.pbix", 100],
    ["practical_2", "work.pdf", 100],
    ["practical_1", "../work.pbix", 100],
    ["practical_1", "work.pbix", 51 * 1024 * 1024],
  ])
    assert.equal(courseFileType(slot, name, size), null);
  assert.equal(
    validFileHeader("application/pdf", new TextEncoder().encode("%PDF-1.7")),
    true,
  );
  assert.equal(
    validFileHeader("application/octet-stream", new Uint8Array([80, 75, 3, 4])),
    true,
  );
  assert.equal(
    validFileHeader(
      "image/png",
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    ),
    true,
  );
  assert.equal(
    validFileHeader("application/pdf", new TextEncoder().encode("<script>")),
    false,
  );
});

test("Versioned approvals persist 0–75%, isolate students and staff notes, and preserve returns/history", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
  create table auth.identities(user_id uuid,provider text);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema auth,storage to authenticated,anon;grant select,insert,delete,update on storage.objects to authenticated;`);
    for (const file of [
      "20261202193117_ssg_foundation.sql",
      "20261210124822_power_bi_course_portal.sql",
      "20261210130111_course_upload_limit.sql",
      "20261210155226_course_submission_versions.sql",
    ])
      await db.exec(await fs.readFile("supabase/migrations/" + file, "utf8"));
    const learner = randomUUID(),
      other = randomUUID(),
      reviewer = randomUUID(),
      admin = randomUUID();
    for (const id of [learner, other, reviewer, admin]) {
      await db.query("insert into auth.users values($1,$2,now())", [
        id,
        `${id}@example.invalid`,
      ]);
      await db.query("insert into auth.identities values($1,'google')", [id]);
    }
    for (const [id, role] of [
      [reviewer, "reviewer"],
      [admin, "administrator"],
    ]) {
      await db.query(
        "insert into public.profiles(id,display_name,status) values($1,'Course Staff','active')",
        [id],
      );
      await db.query(
        "insert into public.user_roles(user_id,role) values($1,$2)",
        [id, role],
      );
    }
    await db.query(
      "insert into ssg_private.gateway_credentials values(pg_catalog.sha256(pg_catalog.convert_to('server-test-only','UTF8')))",
    );
    const as = async (id, aal = "aal1") => {
      await db.exec("reset role");
      await db.query(
        "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
        [id, JSON.stringify({ sub: id, aal, amr: [{ method: "oauth" }] })],
      );
      await db.exec("set role authenticated");
    };
    const rpc = async (action, data = {}) =>
      (
        await db.query("select public.ssg_course_action($1,$2) result", [
          action,
          JSON.stringify(data),
        ])
      ).rows[0].result;
    const finish = async (ticket, secret = "server-test-only") =>
      (
        await db.query("select public.ssg_course_finish($1,$2) result", [
          ticket,
          secret,
        ])
      ).rows[0].result;
    await as(learner);
    const enrollment = await rpc("enroll");
    await rpc("name", {
      name: "पर्थ शुक्ला",
      confirm_name: "पर्थ शुक्ला",
      confirmed: true,
    });
    const progress = async () =>
      courseProgress(
        (
          await db.query(
            "select slot,status from public.course_evidence where enrollment_id=$1",
            [enrollment.id],
          )
        ).rows,
        null,
      ).percent;
    assert.equal(await progress(), 0);
    const uploads = {};
    const upload = async (slot) => {
      await as(learner);
      const external = slot.startsWith("external");
      const ticket = await rpc("prepare_upload", {
        slot,
        file_name: external ? "certificate.pdf" : `${slot}.pbix`,
        mime_type: external ? "application/pdf" : "application/octet-stream",
        byte_size: 100,
        issuer_url: external ? "https://issuer.example/verify" : "",
        certificate_id: external ? "CERT-TEST" : "",
        dax_query: 'EVALUATE ROW("Total", [Total Employees])',
        validation_note:
          "I checked the distinct employee keys and status totals.",
        findings:
          "1. A supported finding about headcount.\n2. A second finding about work modes.",
      });
      await assert.rejects(finish(ticket.id, "wrong"), /Server/);
      await db.query(
        "insert into storage.objects(bucket_id,name,metadata) values('course-evidence',$1,$2)",
        [
          ticket.object_path,
          JSON.stringify({
            size: 100,
            mimetype: external ? "application/pdf" : "application/octet-stream",
          }),
        ],
      );
      const result = await finish(ticket.id);
      assert.equal(result.ok, true);
      assert.equal((await finish(ticket.id)).ok, true);
      const evidence = (
        await db.query("select * from public.course_evidence where slot=$1", [
          slot,
        ])
      ).rows[0];
      assert.equal(evidence.status, "pending_review");
      uploads[slot] = evidence;
      return evidence;
    };
    const review = async (
      slot,
      status = "approved",
      feedback = "",
      note = "staff-only-note",
    ) => {
      await as(reviewer, "aal2");
      const ev = uploads[slot];
      const checklist = Object.fromEntries(
        Object.keys(taskChecks(slot, slot.startsWith("external"))).map((k) => [
          k,
          true,
        ]),
      );
      await rpc("review", {
        id: ev.id,
        submission_id: ev.current_version_id,
        status,
        feedback,
        admin_note: note,
        checklist,
      });
    };
    await upload("external_1");
    assert.equal(await progress(), 0);
    await as(other);
    assert.equal(
      (await db.query("select * from public.course_submission_versions")).rows
        .length,
      0,
    );
    assert.equal(
      (await db.query("select * from storage.objects")).rows.length,
      0,
    );
    await assert.rejects(
      rpc("upload_status", { id: randomUUID() }),
      /not found/,
    );
    await as(learner);
    await assert.rejects(
      rpc("review", {
        id: uploads.external_1.id,
        submission_id: uploads.external_1.current_version_id,
        status: "approved",
      }),
      /Reviewer/,
    );
    await as(reviewer, "aal2");
    await assert.rejects(
      rpc("review", {
        id: uploads.external_1.id,
        submission_id: uploads.external_1.current_version_id,
        status: "approved",
        checklist: {},
      }),
      /checklist/,
    );
    await review("external_1");
    await as(learner);
    assert.equal(await progress(), 25);
    await upload("external_2");
    assert.equal(await progress(), 25);
    await review("external_2");
    await as(learner);
    assert.equal(await progress(), 50);
    for (const slot of ["practical_1", "practical_2"]) {
      await upload(slot);
      await review(slot);
      await as(learner);
      assert.equal(await progress(), 50);
    }
    await upload("practical_3");
    assert.equal(await progress(), 50);
    await review("practical_3");
    await as(learner);
    assert.equal(await progress(), 75);
    assert.equal(
      (await db.query("select * from public.course_reviews")).rows.length,
      0,
    );
    await assert.rejects(
      db.query("update public.course_evidence set status='approved'"),
      /permission/,
    );
    const old = uploads.practical_2.current_version_id;
    await review(
      "practical_2",
      "changes_requested",
      "Please fix the slicer interaction.",
    );
    await as(learner);
    assert.equal(await progress(), 50);
    const replacement = await upload("practical_2");
    assert.notEqual(replacement.current_version_id, old);
    assert.equal(await progress(), 50);
    await as(reviewer, "aal2");
    await assert.rejects(
      rpc("review", {
        id: replacement.id,
        submission_id: old,
        status: "approved",
        checklist: taskChecks("practical_2"),
      }),
      /changed/,
    );
    await review("practical_2");
    await as(learner);
    assert.equal(await progress(), 75);
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.course_submission_versions where slot='practical_2'",
        )
      ).rows[0].n,
      2,
    );
    await as(reviewer, "aal2");
    assert.equal(
      (
        await db.query(
          "select * from public.course_reviews where submission_id=$1",
          [old],
        )
      ).rows.length,
      2,
    );
    await assert.rejects(rpc("approve_dataset"), /Administrator/);
    await db.exec("reset role");
    await db.query(
      "insert into public.course_datasets(course_id,classroom_path,original_path,classroom_sha256,original_sha256,description) values($1,'classroom/test.xlsx','original/test.xlsx','test','test','Sanitized classroom')",
      [enrollment.course_id],
    );
    await db.query(
      "insert into storage.objects(bucket_id,name,metadata) values('course-datasets','classroom/test.xlsx','{}'),('course-datasets','original/test.xlsx','{}')",
    );
    await as(learner);
    assert.equal(
      (await db.query("select * from public.course_datasets")).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where bucket_id='course-datasets'",
        )
      ).rows.length,
      0,
    );
    await as(admin, "aal2");
    await rpc("approve_dataset");
    await as(learner);
    assert.equal(
      (await db.query("select * from public.course_datasets")).rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where bucket_id='course-datasets'",
        )
      ).rows.length,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select * from storage.objects where name='original/test.xlsx'",
        )
      ).rows.length,
      0,
    );
    await as(other);
    assert.equal(
      (await db.query("select * from public.course_datasets")).rows.length,
      0,
    );
  } finally {
    await db.close();
  }
});
