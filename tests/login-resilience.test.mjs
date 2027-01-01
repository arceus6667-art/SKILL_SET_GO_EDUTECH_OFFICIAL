import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";

const migrations = [
  "supabase/migrations/20261226194453_course_approval_policy_profile_gate.sql",
  "supabase/migrations/20261226195649_course_completion_email.sql",
  "supabase/migrations/20270101154500_login_resilience_and_load_hardening.sql",
];

test("Campus-safe auth rate limits and lock-free registration state reads preserve all security checks", async () => {
  const t = await courseTestDb();
  const { db, identity, rpc } = t;
  try {
    const learner = await t.learner("Resilience Test Learner");
    await db.exec("reset role");
    for (const file of migrations) {
      await db.exec(await fs.readFile(file, "utf8"));
    }

    // 1. Verify course_registration('state') acquires NO row-exclusive lock on course_enrollments.
    await identity(learner.id);
    await db.exec("begin");
    const state = await rpc("ssg_course_registration", {
      p_action: "state",
      p_data: {},
    });
    assert.equal(state.completed, true);
    const locks = (
      await db.query(
        "select mode from pg_locks l join pg_class c on c.oid = l.relation where c.relname = 'course_enrollments' and l.mode like '%Exclusive%'",
      )
    ).rows;
    assert.equal(locks.length, 0, "state read must not take an exclusive lock");
    await db.exec("commit");

    // 2. Verify gateway rate limits: auth_oauth allows 120/min, auth allows 30/min, contact stays at 4/min.
    await db.exec("reset role; set role anon");
    const bucket = "b".repeat(64);
    const gw = (action, data = {}) =>
      rpc("ssg_gateway", {
        p_secret: "test-server-secret",
        p_bucket: bucket,
        p_action: action,
        p_data: data,
      });

    for (let i = 0; i < 120; i++) {
      assert.equal((await gw("auth_oauth")).status, "ok", `auth_oauth #${i + 1}`);
    }
    assert.equal((await gw("auth_oauth")).status, "limited");

    for (let i = 0; i < 30; i++) {
      assert.equal((await gw("auth")).status, "ok", `auth #${i + 1}`);
    }
    assert.equal((await gw("auth")).status, "limited");

    // Wrong secret is still rejected immediately.
    assert.equal(
      (
        await rpc("ssg_gateway", {
          p_secret: "wrong-secret",
          p_bucket: "c".repeat(64),
          p_action: "auth_oauth",
          p_data: {},
        })
      ).status,
      "limited",
    );

    // Contact stays strictly limited at 4/min.
    for (let i = 0; i < 4; i++) {
      assert.equal(
        (
          await gw("contact", {
            email: "a@example.invalid",
            subject: "Help",
            category: "login",
            message: "Testing rate limit",
          })
        ).status,
        "ok",
      );
    }
    assert.equal(
      (
        await gw("contact", {
          email: "a@example.invalid",
          subject: "Help",
          category: "login",
          message: "Fifth attempt",
        })
      ).status,
      "limited",
    );
  } finally {
    await db.close();
  }
});
