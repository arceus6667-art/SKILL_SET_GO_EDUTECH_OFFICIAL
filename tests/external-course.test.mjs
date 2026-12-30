import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";
import {
  courseProgress,
  external2Course,
  externalProvidersSummary,
  needsExternal2AlternativeNotice,
} from "../lib/course-model.ts";

const NEW_EXTERNAL_2_URL =
  "https://www.simplilearn.com/learn-power-bi-data-modeling-with-dax-skillup";
const NEW_EXTERNAL_2_TITLE = "Learn Power BI Data Modeling with DAX";

test("Both external courses use Simplilearn SkillUp, keep 28h allocation and enforce safe admin configuration", async () => {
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
    assert.equal(config.external_courses[1].slot, "external_2");
    assert.equal(config.external_courses[1].title, NEW_EXTERNAL_2_TITLE);
    assert.equal(config.external_courses[1].provider, "Simplilearn SkillUp");
    assert.equal(config.external_courses[1].minutes, 360);
    assert.equal(config.external_courses[1].url, NEW_EXTERNAL_2_URL);
    assert.equal(config.estimated_minutes, 1680);
    assert.equal(
      externalProvidersSummary(config),
      "Two Simplilearn SkillUp courses",
    );

    const learner = await t.learner();
    assert.ok(learner.enrollment.id);
    await assert.rejects(
      t.action("configure", { external_courses: config.external_courses }),
      /Administrator/,
    );
    await t.identity(t.staff, "aal1");
    await assert.rejects(
      t.action("configure", { external_courses: config.external_courses }),
      /Administrator/,
    );
    await t.identity(t.staff, "aal2");
    await t.action("configure", { external_courses: config.external_courses });
    // Admin can also adjust duration while preserving the approved Simplilearn URL.
    await t.action("configure", {
      external_courses: [
        config.external_courses[0],
        { ...config.external_courses[1], minutes: 316 },
      ],
    });
    const updated = (
      await t.db.query("select * from public.course_configuration")
    ).rows[0];
    assert.equal(updated.external_courses[1].minutes, 316);
    assert.equal(updated.external_courses[1].url, NEW_EXTERNAL_2_URL);

    // Reject unapproved URLs, mismatched providers, and null providers.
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
          config.external_courses[0],
          {
            ...config.external_courses[1],
            url: "https://www.simplilearn.com/unapproved-course-skillup",
          },
        ],
      }),
      /approved provider/,
    );
    await assert.rejects(
      t.action("configure", {
        external_courses: [
          config.external_courses[0],
          {
            ...config.external_courses[1],
            provider: "Infosys Springboard",
            url: NEW_EXTERNAL_2_URL,
          },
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

test("External Certificate 2 popup targets only students who have not completed Milestone 2", () => {
  const simplilearnConfig = {
    external_courses: [
      {
        slot: "external_1",
        title: "Microsoft Power BI for Beginners",
        provider: "Simplilearn SkillUp",
        minutes: 360,
        url: "https://simpli-web.app.link/e/SRn6Yc78qVb",
      },
      {
        slot: "external_2",
        title: NEW_EXTERNAL_2_TITLE,
        provider: "Simplilearn SkillUp",
        minutes: 360,
        url: NEW_EXTERNAL_2_URL,
      },
    ],
  };
  const infosysConfig = {
    external_courses: [
      simplilearnConfig.external_courses[0],
      {
        slot: "external_2",
        title: "Power BI for Business Professionals",
        provider: "Infosys Springboard",
        minutes: 316,
        url: "https://infyspringboard.onwingspan.com/web/en/login?ref=%2Fapp%2Ftoc%2Flex_auth_01329487630381056036366_shared%2Foverview",
      },
    ],
  };

  assert.equal(external2Course(simplilearnConfig)?.url, NEW_EXTERNAL_2_URL);
  assert.equal(
    externalProvidersSummary(infosysConfig),
    "Simplilearn SkillUp + Infosys Springboard",
  );

  // Students who have NOT completed external_2 MUST see the popup.
  assert.equal(needsExternal2AlternativeNotice([], simplilearnConfig), true);
  assert.equal(
    needsExternal2AlternativeNotice(
      [{ slot: "external_1", status: "approved" }],
      simplilearnConfig,
    ),
    true,
  );
  assert.equal(
    needsExternal2AlternativeNotice(
      [
        { slot: "external_1", status: "approved" },
        { slot: "external_2", status: "changes_requested" },
      ],
      simplilearnConfig,
    ),
    true,
  );

  // Students who ALREADY completed or submitted external_2 MUST NOT see the popup.
  assert.equal(
    needsExternal2AlternativeNotice(
      [{ slot: "external_2", status: "approved" }],
      simplilearnConfig,
    ),
    false,
  );
  assert.equal(
    needsExternal2AlternativeNotice(
      [
        { slot: "external_1", status: "approved" },
        { slot: "external_2", status: "approved" },
      ],
      simplilearnConfig,
    ),
    false,
  );
  assert.equal(
    needsExternal2AlternativeNotice(
      [{ slot: "external_2", status: "pending_review" }],
      simplilearnConfig,
    ),
    false,
  );

  // No Simplilearn alternative popup if external_2 is still Infosys.
  assert.equal(needsExternal2AlternativeNotice([], infosysConfig), false);
});

test("Production migration order preserves existing approved Infosys submissions and works with automatic approval policy", async () => {
  const t = await courseTestDb({ skipExternal2: true });
  const { db, identity, rpc, action } = t;
  try {
    const completedLearner = await t.learner("Completed Infosys Student");
    const incompleteLearner = await t.learner("Pending External2 Student");

    await db.exec("reset role");
    // Simulate a student who already completed Infosys Springboard external_2 before migration.
    await db.query(
      "insert into public.course_evidence(enrollment_id,slot,status,object_path) values($1,'external_2','approved',$2)",
      [
        completedLearner.enrollment.id,
        `${completedLearner.enrollment.id}/infosys-cert.pdf`,
      ],
    );

    // Apply existing production migrations first, then the new External Course 2 migration.
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261226194453_course_approval_policy_profile_gate.sql",
        "utf8",
      ),
    );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261226195649_course_completion_email.sql",
        "utf8",
      ),
    );
    const before = (
      await db.query("select * from public.course_configuration")
    ).rows[0];
    assert.equal(before.external_courses[1].provider, "Infosys Springboard");

    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261230203000_replace_second_power_bi_course.sql",
        "utf8",
      ),
    );

    const config = (
      await db.query("select * from public.course_configuration")
    ).rows[0];
    assert.equal(config.external_courses[0].provider, "Simplilearn SkillUp");
    assert.equal(config.external_courses[1].provider, "Simplilearn SkillUp");
    assert.equal(config.external_courses[1].title, NEW_EXTERNAL_2_TITLE);
    assert.equal(config.external_courses[1].url, NEW_EXTERNAL_2_URL);
    assert.equal(config.approval_mode, "automatic");

    const completedEv = (
      await db.query(
        "select slot,status from public.course_evidence where enrollment_id=$1",
        [completedLearner.enrollment.id],
      )
    ).rows;
    assert.equal(courseProgress(completedEv, null).milestones[1], true);
    assert.equal(needsExternal2AlternativeNotice(completedEv, config), false);

    let incompleteEv = (
      await db.query(
        "select slot,status from public.course_evidence where enrollment_id=$1",
        [incompleteLearner.enrollment.id],
      )
    ).rows;
    assert.equal(courseProgress(incompleteEv, null).milestones[1], false);
    assert.equal(needsExternal2AlternativeNotice(incompleteEv, config), true);

    // Incomplete student uploads their new Simplilearn certificate; auto-approval completes Milestone 2 and stops the popup.
    await identity(incompleteLearner.id);
    const ticket = await action("prepare_upload", {
      slot: "external_2",
      file_name: "simplilearn-dax.pdf",
      byte_size: 128,
      mime_type: "application/pdf",
    });
    await db.exec("reset role");
    await db.query(
      "insert into storage.objects(bucket_id,name,metadata) values('course-evidence',$1,$2)",
      [
        ticket.object_path,
        JSON.stringify({ size: 128, mimetype: "application/pdf" }),
      ],
    );
    await identity(incompleteLearner.id);
    const finished = await rpc("ssg_course_finish", {
      p_ticket: ticket.id,
      p_secret: "test-server-secret",
    });
    assert.equal(finished.status, "approved");

    await db.exec("reset role");
    incompleteEv = (
      await db.query(
        "select slot,status from public.course_evidence where enrollment_id=$1",
        [incompleteLearner.enrollment.id],
      )
    ).rows;
    assert.equal(courseProgress(incompleteEv, null).milestones[1], true);
    assert.equal(needsExternal2AlternativeNotice(incompleteEv, config), false);
  } finally {
    await db.close();
  }
});
