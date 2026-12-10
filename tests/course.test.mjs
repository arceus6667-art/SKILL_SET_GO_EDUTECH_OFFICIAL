import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import {
  courseReturn,
  coursePortal,
  certificateName,
  courseProgress,
} from "../lib/course-model.ts";

test("Course return accepts only the exact internal portal; names preserve Unicode", () => {
  assert.equal(courseReturn(coursePortal), coursePortal);
  for (const input of [
    "//evil.example",
    "https://evil.example",
    "/admin",
    coursePortal + "?next=/admin",
    coursePortal + "/../admin",
    null,
  ])
    assert.equal(courseReturn(input), null);
  assert.equal(certificateName("  पर्थ शुक्ला  "), "पर्थ शुक्ला");
  assert.equal(certificateName("Jose\u0301 García"), "José García");
  assert.equal(certificateName("Name\nOther"), null);
});

test("Progress requires approvals, all three practicals and a persisted exam pass", () => {
  const evidence = [
    { slot: "external_1", status: "approved" },
    { slot: "external_2", status: "pending_review" },
    ...[1, 2, 3].map((n) => ({
      slot: `practical_${n}`,
      status: n === 3 ? "changes_requested" : "approved",
    })),
  ];
  assert.equal(courseProgress(evidence, null).percent, 25);
  evidence[1].status = "approved";
  assert.equal(courseProgress(evidence, null).complete, 2);
  evidence[4].status = "approved";
  assert.equal(
    courseProgress(evidence, { status: "passed", passed_at: null }).percent,
    75,
  );
  assert.equal(
    courseProgress(evidence, { status: "passed", passed_at: "2026-12-10" })
      .percent,
    100,
  );
});

test("Course database isolates identities, prevents duplicates and protects progress, names and files", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create table auth.identities(user_id uuid,provider text);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
      alter table storage.objects enable row level security;
      grant usage on schema auth,storage to authenticated,anon;
      grant select,insert,delete on storage.objects to authenticated;
    `);
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261202193117_ssg_foundation.sql",
        "utf8",
      ),
    );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261210124822_power_bi_course_portal.sql",
        "utf8",
      ),
    );
    const learner = randomUUID(),
      other = randomUUID(),
      staff = randomUUID();
    for (const id of [learner, other, staff]) {
      await db.query("insert into auth.users values($1,$2,now());", [
        id,
        `${id}@example.invalid`,
      ]);
      await db.query("insert into auth.identities values($1,'google')", [id]);
    }
    await db.query(
      "insert into public.profiles(id,display_name,status) values($1,'Course Admin','active')",
      [staff],
    );
    await db.query(
      "insert into public.user_roles(user_id,role) values($1,'administrator')",
      [staff],
    );
    const claims = async (id, method = "oauth", aal = "aal1") => {
      await db.exec("reset role");
      await db.query(
        "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
        [id, JSON.stringify({ sub: id, aal, amr: [{ method }] })],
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
    await claims(learner, "password");
    await assert.rejects(rpc("enroll"), /Google/);
    await claims(learner);
    const first = await rpc("enroll");
    assert.equal((await rpc("enroll")).id, first.id);
    await assert.rejects(
      rpc("name", { name: "पर्थ शुक्ला", confirm_name: "पर्थ शुक्ला" }),
      /confirm/,
    );
    await assert.rejects(
      rpc("submit", {
        slot: "external_1",
        object_path: `${first.id}/${randomUUID()}.pdf`,
      }),
      /Confirm/,
    );
    const setName = (name) =>
      rpc("name", { name, confirm_name: name, confirmed: true });
    await setName("पर्थ शुक्ला");
    await setName("José García");
    assert.equal((await rpc("enroll")).certificate_name, "José García");
    await assert.rejects(
      db.query(
        "update public.course_enrollments set certificate_name='Forged'",
      ),
      /permission/,
    );
    await assert.rejects(
      db.query(
        "insert into public.user_roles(user_id,role) values($1,'administrator')",
        [learner],
      ),
      /permission/,
    );
    const path = `${first.id}/${randomUUID()}.pdf`;
    await db.query(
      "insert into storage.objects(bucket_id,name) values('course-evidence',$1)",
      [path],
    );
    await rpc("submit", { slot: "external_1", object_path: path });
    const row = (await db.query("select * from public.course_evidence"))
      .rows[0];
    assert.equal(row.status, "pending_review");
    await assert.rejects(
      db.query("update public.course_evidence set status='approved'"),
      /permission/,
    );
    await assert.rejects(
      rpc("review", { id: row.id, status: "approved", object_path: path }),
      /Administrator/,
    );
    await claims(other);
    assert.equal(
      (await db.query("select * from public.course_enrollments")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from public.course_evidence")).rows.length,
      0,
    );
    assert.equal(
      (await db.query("select * from storage.objects")).rows.length,
      0,
    );
    await assert.rejects(
      db.query(
        "insert into storage.objects(bucket_id,name) values('course-evidence',$1)",
        [`${first.id}/${randomUUID()}.pdf`],
      ),
      /row-level/,
    );
    await claims(staff);
    await assert.rejects(
      rpc("review", { id: row.id, status: "approved", object_path: path }),
      /Administrator/,
    );
    await claims(staff, "oauth", "aal2");
    await rpc("review", {
      id: row.id,
      status: "changes_requested",
      object_path: path,
      feedback: "Upload the completed certificate.",
    });
    await claims(learner);
    const replacement = `${first.id}/${randomUUID()}.pdf`;
    await db.query(
      "insert into storage.objects(bucket_id,name) values('course-evidence',$1)",
      [replacement],
    );
    await rpc("submit", { slot: "external_1", object_path: replacement });
    await claims(staff, "oauth", "aal2");
    await assert.rejects(
      rpc("review", { id: row.id, status: "approved", object_path: path }),
      /changed/,
    );
    await rpc("review", {
      id: row.id,
      status: "approved",
      object_path: replacement,
    });
    await claims(learner);
    await assert.rejects(
      rpc("submit", { slot: "external_1", object_path: path }),
      /already/,
    );
    assert.equal(
      (await db.query("select * from public.course_exam_results")).rows[0]
        .status,
      "not_available",
    );
    await db.exec("reset role");
    await db.query(
      "insert into public.course_credentials(enrollment_id,certificate_name,document_number) values($1,'José García','TEST-COURSE-ONLY')",
      [first.id],
    );
    await claims(learner);
    await assert.rejects(setName("Another Name"), /issued/);
    await db.exec("reset role");
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.user_roles where user_id=$1",
          [learner],
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.enrollments where user_id=$1",
          [learner],
        )
      ).rows[0].n,
      0,
    );
    await db.exec("set role anon");
    await assert.rejects(rpc("enroll"), /permission/);
  } finally {
    await db.close();
  }
});
