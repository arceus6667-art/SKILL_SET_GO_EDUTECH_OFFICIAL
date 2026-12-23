import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";
const catalog = JSON.parse(
  await fs.readFile("content/internship-handbooks-2027.json", "utf8"),
);
test("official handbooks: all domains, scoped access, evidence and immutable document versions", async () => {
  const t = await courseTestDb();
  const { db, identity, staff, user } = t;
  try {
    await db.exec("reset role");
    await db.exec(
      await fs.readFile("tests/support/internship-existing-schema.sql", "utf8"),
    );
    for (const source of catalog.filter((x) => x.domain))
      await db.query(
        "insert into public.internship_domains(slug,title,category,summary,duration,delivery) values($1,$1,'Test','Official source fixture','Four weeks','Virtual')",
        [source.domain],
      );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261223204312_internship_execution.sql",
        "utf8",
      ),
    );
    const migration = await fs.readFile(
      "supabase/migrations/20261223212439_domain_handbook_content.sql",
      "utf8",
    );
    await db.exec(migration);
    const count = async (table) =>
      (await db.query(`select count(*)::int n from public.${table}`)).rows[0].n;
    assert.equal(await count("learning_resources"), 13);
    assert.equal(await count("internship_credential_options"), 60);
    assert.equal(await count("assignments"), 48);
    assert.equal(
      (
        await db.query(
          "select sum(jsonb_array_length(task_requirements))::int n from public.assignments",
        )
      ).rows[0].n,
      187,
    );
    const ids = (
      await db.query("select id from public.learning_resources order by id")
    ).rows;
    const seed = migration.slice(
      migration.indexOf("do $import$"),
      migration.indexOf("end $import$;") + 14,
    );
    await db.exec(seed);
    assert.deepEqual(
      (await db.query("select id from public.learning_resources order by id"))
        .rows,
      ids,
    );
    assert.equal(await count("internship_credential_options"), 60);
    const a = await user("student"),
      b = await user("student");
    await db.exec("reset role");
    const cohort = (
      await db.query("select id from public.batches where code='SSG-JAN-2027'")
    ).rows[0].id;
    const domains = (
      await db.query("select id,slug from public.internship_domains")
    ).rows;
    const common = (
      await db.query(
        "select id from public.learning_resources where document_key='universal-guidance'",
      )
    ).rows[0].id;
    const call = (action, data = {}) =>
      t.rpc("ssg_internship", { p_action: action, p_data: data });
    for (const [index, domain] of domains.entries()) {
      const learner = index === 0 ? a : await user("student");
      await db.exec("reset role");
      const eid = (
        await db.query(
          "insert into public.enrollments(user_id,batch_id,domain_id,status) values($1,$2,$3,'active') returning id",
          [learner, cohort, domain.id],
        )
      ).rows[0].id;
      const rid = (
        await db.query(
          "select id from public.learning_resources where domain_id=$1",
          [domain.id],
        )
      ).rows[0].id;
      const foreign = (
        await db.query(
          "select id from public.learning_resources where domain_id<>$1 limit 1",
          [domain.id],
        )
      ).rows[0].id;
      await identity(learner);
      const state = await call("state", { enrollment: eid });
      assert.equal(state.status, "ok");
      assert.equal(state.weeks.length, 4);
      assert.equal(state.resources.length, 2);
      assert.equal(state.options.length, 5);
      assert.equal(
        (await t.rpc("ssg_handbook_read", { p_id: common, p_enrollment: eid }))
          .status,
        "ok",
      );
      assert.equal(
        (await t.rpc("ssg_handbook_read", { p_id: rid, p_enrollment: eid }))
          .status,
        "ok",
      );
      assert.equal(
        await t.rpc("ssg_handbook_read", { p_id: foreign, p_enrollment: eid }),
        null,
      );
      for (const week of state.weeks) {
        const evidence = Object.fromEntries(
          week.task_requirements.map((task) => [task.id, { ready: true }]),
        );
        assert.equal(
          (
            await call("submit", {
              enrollment: eid,
              id: week.id,
              evidence,
              originality: true,
            })
          ).status,
          "evidence_required",
        );
        for (const item of Object.values(evidence))
          item.github = "https://github.com/example/classroom";
        const submitted = await call("submit", {
          enrollment: eid,
          id: week.id,
          evidence,
          originality: true,
        });
        assert.equal(submitted.status, "ok");
        const saved = await call("state", { enrollment: eid });
        assert.ok(saved.eligibility.weeks_approved < 4);
        assert.notEqual(
          saved.weeks.find((w) => w.id === week.id).submissions[0].status,
          "approved",
        );
        await identity(staff, "aal2");
        assert.equal(
          (
            await call("review", {
              id: submitted.id,
              decision: "approved",
              feedback: "Source deliverables checked",
            })
          ).status,
          "ok",
        );
        await identity(learner);
      }
      await identity(b);
      assert.equal((await call("state", { enrollment: eid })).status, "denied");
      assert.equal(
        await t.rpc("ssg_handbook_read", { p_id: rid, p_enrollment: eid }),
        null,
      );
    }
    await identity(staff);
    assert.equal(
      (await t.rpc("ssg_handbook_manage", { p_data: {} })).status,
      "denied",
    );
    await identity(staff, "aal2");
    assert.equal((await call("staff_state")).resource_versions.length, 13);
    const path = staff + "/new-version.pdf";
    await db.exec("reset role");
    await db.query(
      'insert into storage.objects(bucket_id,name,metadata) values(\'learning-resources\',$1,\'{"mimetype":"application/pdf","size":100}\')',
      [path],
    );
    await identity(staff, "aal2");
    const payload = {
      path,
      document_key: "universal-guidance",
      version: "2027.02",
      title: "Universal updated guidance",
      sha256: "a".repeat(64),
      byte_size: 100,
    };
    const updated = await t.rpc("ssg_handbook_manage", { p_data: payload });
    assert.equal(updated.status, "ok");
    assert.equal(
      (await t.rpc("ssg_handbook_manage", { p_data: payload })).id,
      updated.id,
    );
    assert.equal(
      (
        await t.rpc("ssg_handbook_manage", {
          p_data: { ...payload, sha256: "b".repeat(64) },
        })
      ).status,
      "new_version_required",
    );
    assert.equal(
      (await t.rpc("ssg_handbook_read", { p_id: common })).status,
      "ok",
    );
    await identity(a);
    assert.equal(await t.rpc("ssg_handbook_read", { p_id: common }), null);
    assert.equal(
      (
        await t.rpc("ssg_handbook_read", {
          p_id: updated.id,
        })
      ).status,
      "ok",
    );
  } finally {
    await db.close();
  }
});
