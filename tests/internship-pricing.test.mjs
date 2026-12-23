import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { courseTestDb } from "./support/course-db.mjs";
test("new internship checkout costs 100000 paise while historic paid amounts and discount purchases remain unchanged", async () => {
  const t = await courseTestDb({ legacyStore: true });
  const { db, identity, staff } = t;
  try {
    await db.exec(
      "reset role;alter table ssg_private.cashfree_orders add column application_id uuid;",
    );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261210092637_cashfree_checkout.sql",
        "utf8",
      ),
    );
    await db.exec(
      await fs.readFile(
        "supabase/migrations/20261223204330_internship_pricing.sql",
        "utf8",
      ),
    );
    const learner = await t.learner("Test Price Learner");
    await db.exec("reset role");
    const b = (
      await db.query(
        "insert into public.batches(code,starts_at,opens_at,closes_at,capacity,published,registration_mode) values('PRICE-TEST',now()+interval '3 days',now()-interval '1 day',now()+interval '1 day',20,true,'internal') returning id",
      )
    ).rows[0].id;
    const d = (
      await db.query(
        "insert into public.internship_domains(slug,title,category,summary,duration,delivery,published,enrollment_enabled,fee_minor) values('price-test','Test Domain','Test','Test','Four weeks','Virtual',true,true,100000) returning id",
      )
    ).rows[0].id;
    const app = (
      await db.query(
        "insert into public.applications(batch_id,domain_id,legal_name,email,phone,country,institution,degree,academic_year) values($1,$2,'Test Student','historic@example.invalid','9876543210','India','Test College','BSc','2026') returning id,reference",
        [b, d],
      )
    ).rows[0];
    const bucket = "a".repeat(64),
      gateway = (action, data) =>
        t.rpc("ssg_gateway", {
          p_secret: "test-server-secret",
          p_bucket: bucket,
          p_action: action,
          p_data: { ...data, pricing_version: "2027-1000" },
        });
    const stale = await t.rpc("ssg_gateway", {
      p_secret: "test-server-secret",
      p_bucket: bucket,
      p_action: "payment_prepare",
      p_data: { reference: app.reference, environment: "production" },
    });
    assert.equal(stale.status, "refresh_required");
    const first = await gateway("payment_prepare", {
      reference: app.reference,
      environment: "production",
    });
    assert.equal(first.amount_minor, 100000);
    assert.equal(
      (
        await gateway("payment_prepare", {
          reference: app.reference,
          environment: "production",
        })
      ).payment_id,
      first.payment_id,
    );
    assert.equal(
      (
        await gateway("payment_confirm", {
          order_id: first.order_id,
          environment: "production",
        })
      ).status,
      "paid",
    );
    const expected = await t.rpc("ssg_internship_payment_expected", {
      p_secret: "test-server-secret",
      p_order: first.order_id,
      p_environment: "production",
    });
    assert.equal(expected.amount_minor, 100000);
    await db.exec("reset role");
    await db.query(
      "update public.payments set amount_minor=50000 where id=$1",
      [first.payment_id],
    );
    assert.equal(
      (
        await gateway("payment_prepare", {
          reference: app.reference,
          environment: "production",
        })
      ).status,
      "paid",
    );
    assert.equal(
      (
        await db.query("select amount_minor from public.payments where id=$1", [
          first.payment_id,
        ])
      ).rows[0].amount_minor,
      50000,
    );
    await identity(staff, "aal2");
    await t.rpc("ssg_course_store", {
      p_action: "configure",
      p_data: { opens_at: "2000-12-20T00:00:00+05:30" },
    });
    await identity(learner.id);
    const purchase = await t.rpc("ssg_course_store", {
      p_action: "prepare",
      p_data: {
        offer: "internship",
        pricing_version: "2027-1000",
        environment: "sandbox",
        phone: "9876543210",
        batch_id: b,
        domain_id: d,
        institution: "Test College",
        degree: "BSc",
        academic_year: "2026",
        policies_accepted: true,
      },
    });
    assert.equal(purchase.purchase.amount_minor, 100000);
  } finally {
    await db.close();
  }
});
