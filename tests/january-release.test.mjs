import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";
import { batchPhase } from "../lib/batch.ts";
import { workspaceHome, workspaceRedirect } from "../lib/navigation-model.ts";
test("January release: cutoff, approved templates, manual accounts, password gate and retry safety", async () => {
  const t = await courseTestDb();
  const { db, identity, staff } = t;
  try {
    await db.exec(
      "reset role;create role service_role;grant usage on schema auth,ssg_private to service_role;alter table auth.users add column raw_app_meta_data jsonb default '{}',add column encrypted_password text;",
    );
    await db.exec(
      await fs.readFile("tests/support/internship-existing-schema.sql", "utf8"),
    );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261223204312_internship_execution.sql",
        "utf8",
      ),
    );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261223214950_january_release_accounts.sql",
        "utf8",
      ),
    );
    const batch = (
      await db.query("select * from public.batches where code='SSG-JAN-2027'")
    ).rows[0];
    assert.equal(batch.published, true);
    assert.equal(batch.registration_mode, "internal");
    assert.equal(
      new Date(batch.closes_at).toISOString(),
      "2027-01-14T18:29:00.000Z",
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.internship_document_templates where active and approved_at is not null",
        )
      ).rows[0].n,
      3,
    );
    // Keep account-creation tests deterministic after the real intake date.
    await db.query(
      "update public.batches set opens_at=now()-interval '1 day',closes_at=now()+interval '1 day',starts_at=now()+interval '2 days',ends_at=now()+interval '30 days' where id=$1",
      [batch.id],
    );
    const domain = (
      await db.query(
        "insert into public.internship_domains(slug,title,category,summary,duration,delivery,published,enrollment_enabled) values('manual-test','Test Domain','Test','Test content','Four weeks','Virtual',true,true) returning id",
      )
    ).rows[0].id;
    const details = {
      name: "Test Learner",
      email: "manual-test@example.invalid",
      student_id: "SSG-JAN-TEST",
      batch: batch.id,
      domain,
      reason: "Authorized isolated test admission",
    };
    const context = () =>
      t.rpc("ssg_account_creation_context", { p_data: details });
    await identity(staff);
    assert.equal((await context()).status, "denied");
    await identity(staff, "aal2");
    const job = await context();
    assert.equal(job.status, "ok");
    assert.equal((await context()).job, job.job);
    const uid = await t.user();
    await db.exec("reset role");
    await db.query(
      "update auth.users set email=$1,encrypted_password='initial-test-hash',raw_app_meta_data=$2 where id=$3",
      [details.email, JSON.stringify({ ssg_manual_job: job.job }), uid],
    );
    await identity(staff, "aal2");
    await assert.rejects(
      t.rpc("ssg_account_creation_finish", {
        p_actor: staff,
        p_job: job.job,
        p_user: uid,
      }),
      /permission denied/,
    );
    await db.exec(
      "reset role;select set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);set role service_role;",
    );
    const finish = () =>
      t.rpc("ssg_account_creation_finish", {
        p_actor: staff,
        p_job: job.job,
        p_user: uid,
      });
    const created = await finish();
    assert.equal(created.status, "ok");
    assert.equal((await finish()).enrollment, created.enrollment);
    await identity(uid);
    assert.equal(
      (await t.rpc("ssg_password_change_complete", {})).status,
      "new_password_required",
    );
    const call = () =>
      t.rpc("ssg_internship", {
        p_action: "state",
        p_data: { enrollment: created.enrollment },
      });
    assert.equal((await call()).status, "denied");
    await db.exec("reset role");
    await db.query(
      "update auth.users set encrypted_password='new-test-hash' where id=$1",
      [uid],
    );
    await identity(uid);
    assert.equal(
      (await t.rpc("ssg_password_change_complete", {})).status,
      "ok",
    );
    assert.equal((await call()).status, "ok");
    await db.exec("reset role");
    assert.equal(
      (
        await db.query(
          "select must_change_password from public.profiles where id=$1",
          [uid],
        )
      ).rows[0].must_change_password,
      false,
    );
    assert.deepEqual(
      (
        await db.query("select role from public.user_roles where user_id=$1", [
          uid,
        ])
      ).rows.map((r) => r.role),
      ["student"],
    );
    await db.query("update public.batches set closes_at=now() where id=$1", [
      batch.id,
    ]);
    await identity(staff, "aal2");
    const closed = await t.rpc("ssg_account_creation_context", {
      p_data: {
        ...details,
        email: "other@example.invalid",
        student_id: "SSG-JAN-OTHER",
      },
    });
    assert.equal(closed.status, "registration_closed");
  } finally {
    await db.close();
  }
});
test("registration closes at 14 January 2027 23:59 IST and first-login navigation stays gated", () => {
  const batch = {
    id: "SSG-JAN-2027",
    opensAt: "2026-12-20T00:00:00+05:30",
    closesAt: "2027-01-14T23:59:00+05:30",
    startsAt: "2027-01-15T00:00:00+05:30",
  };
  assert.equal(batchPhase(batch, Date.parse(batch.closesAt) - 1), "open");
  assert.equal(batchPhase(batch, Date.parse(batch.closesAt)), "closed");
  const state = { kind: "password", key: "test" };
  assert.equal(workspaceHome(state), "/auth/password");
  for (const path of ["/", "/student", "/student/file/id", "/courses"])
    assert.equal(workspaceRedirect(state, path), "/auth/password");
  assert.equal(workspaceRedirect(state, "/auth/password"), null);
});
