import test from "node:test";
import assert from "node:assert/strict";
import { courseTestDb } from "./support/course-db.mjs";
test("First course uses Simplilearn, preserves the second milestone and supports safe admin configuration", async () => {
  const t = await courseTestDb();
  try {
    const config = (
      await t.db.query("select * from public.course_configuration")
    ).rows[0];
    assert.equal(
      config.external_courses[0].url,
      "https://simpli-web.app.link/e/SRn6Yc78qVb",
    );
    assert.equal(config.external_courses[0].provider, "Simplilearn SkillUp");
    assert.equal(config.external_courses[0].minutes, 360);
    assert.equal(config.external_courses[1].provider, "Infosys Springboard");
    assert.equal(config.external_courses[1].minutes, 316);
    assert.equal(config.estimated_minutes, 1680);
    const learner = await t.learner();
    assert.ok(learner.enrollment.id);
    await assert.rejects(
      t.action("configure", { external_courses: config.external_courses }),
      /Administrator/,
    );
    await t.identity(t.staff, "aal2");
    await t.action("configure", { external_courses: config.external_courses });
    await assert.rejects(
      t.action("configure", {
        external_courses: [
          { ...config.external_courses[0], url: "https://evil.invalid/" },
          config.external_courses[1],
        ],
      }),
      /approved provider/,
    );
    await assert.rejects(
      t.action("configure", {
        external_courses: [
          { ...config.external_courses[0], provider: null },
          config.external_courses[1],
        ],
      }),
      /approved provider/,
    );
  } finally {
    await t.db.close();
  }
});
