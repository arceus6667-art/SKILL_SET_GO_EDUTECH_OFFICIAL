import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";
test("allotted internship account provisioning requires staff MFA, verified payment, trusted service identity and preserves one enrollment", async () => {
  const t = await courseTestDb({ legacyStore: true });
  const { db, identity, staff } = t;
  try {
    await db.exec(`reset role;create role service_role;grant usage on schema auth to service_role;alter table ssg_private.cashfree_orders add column application_id uuid;
 create table ssg_private.onboarding_jobs(id uuid default gen_random_uuid(),application_id uuid,enrollment_id uuid,status text,lease uuid,lease_until timestamptz,last_error text,updated_at timestamptz);`);
    for (const file of [
      "tests/support/internship-existing-schema.sql",
      "supabase/migrations/20261223204312_internship_execution.sql",
      "supabase/migrations/20261210092637_cashfree_checkout.sql",
      "supabase/migrations/20261223204330_internship_pricing.sql",
      "supabase/migrations/20261223204331_internship_account_provisioning.sql",
    ])
      await db.exec(await fs.readFile(file, "utf8"));
    const uid = await t.user();
    await db.exec("reset role");
    const domain = (
      await db.query(
        "insert into public.internship_domains(slug,title,category,summary,duration,delivery) values('provision-test','Test Domain','Test','Isolated test','Four weeks','Virtual') returning id",
      )
    ).rows[0].id;
    const batch = (
      await db.query("select id from public.batches where code='SSG-JAN-2027'")
    ).rows[0].id;
    const app = (
      await db.query(
        "insert into public.applications(batch_id,domain_id,legal_name,email,phone,country,institution,degree,academic_year,status) select $1,$2,'Provision Test Learner',email,'9876543210','India','Test College','BSc','2027','approved' from auth.users where id=$3 returning id",
        [batch, domain, uid],
      )
    ).rows[0].id;
    const context = () =>
      t.rpc("ssg_internship_provision_context", { p_application: app });
    await identity(uid);
    assert.equal((await context()).status, "denied");
    await assert.rejects(
      t.rpc("ssg_internship_provision_finish", {
        p_actor: staff,
        p_application: app,
        p_user: uid,
      }),
      /permission denied/,
    );
    await identity(staff);
    assert.equal((await context()).status, "denied");
    await identity(staff, "aal2");
    assert.equal(
      (await context()).status,
      "verified_payment_and_approval_required",
    );
    await db.exec("reset role");
    const payment = (
      await db.query(
        "insert into public.payments(application_id,amount_minor,currency,status,review_status,provider_environment,provider_reference) values($1,100000,'INR','paid','verified','production','ssg-test-verified') returning id",
        [app],
      )
    ).rows[0].id;
    await db.query(
      "insert into public.audit_logs(action,entity_id) values('cashfree.payment_verified',$1)",
      [payment],
    );
    await identity(staff, "aal2");
    assert.equal((await context()).status, "ok");
    await db.exec(
      "reset role;select set_config('request.jwt.claims','{\"role\":\"service_role\"}',false);set role service_role;",
    );
    const finish = () =>
      t.rpc("ssg_internship_provision_finish", {
        p_actor: staff,
        p_application: app,
        p_user: uid,
      });
    const first = await finish(),
      retry = await finish();
    assert.equal(first.status, "ok");
    assert.equal(first.enrollment, retry.enrollment);
    assert.match(first.student_id, /^SSG-INT-[A-F0-9]{12}$/);
    assert.equal(retry.student_id, first.student_id);
    await identity(uid);
    const state = await t.rpc("ssg_internship", {
      p_action: "state",
      p_data: { enrollment: first.enrollment },
    });
    assert.equal(state.status, "ok");
    assert.equal(state.profile.name, "Provision Test Learner");
  } finally {
    await db.close();
  }
});
