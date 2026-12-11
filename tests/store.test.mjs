import test from "node:test";
import assert from "node:assert/strict";
import { courseTestDb } from "./support/course-db.mjs";
import { verifiedStoreOrder, validStoreOrder } from "../lib/store-model.ts";
test("Store provider verification binds order, price and currency", () => {
  const id = "ssgs_00000000-0000-0000-0000-000000000001";
  assert.equal(validStoreOrder(id), true);
  assert.equal(validStoreOrder("ssg_foreign"), false);
  for (const price of [50, 150, 400]) {
    const order = { order_id: id, order_amount: price, order_currency: "INR" };
    assert.equal(
      verifiedStoreOrder(order, id, {
        amount_minor: price * 100,
        currency: "INR",
      }),
      true,
    );
    assert.equal(
      verifiedStoreOrder({ ...order, order_amount: 1 }, id, {
        amount_minor: price * 100,
        currency: "INR",
      }),
      false,
    );
    assert.equal(
      verifiedStoreOrder({ ...order, order_currency: "USD" }, id, {
        amount_minor: price * 100,
        currency: "INR",
      }),
      false,
    );
  }
});
test("Optional store: server prices, deduplication, verified payment, isolated fulfillment and access", async () => {
  const t = await courseTestDb();
  const { db, rpc, identity, learner, staff } = t;
  try {
    const a = await learner("Test Learner"),
      b = await learner("Other Learner");
    const store = (action, data = {}) =>
      rpc("ssg_course_store", { p_action: action, p_data: data });
    await identity(a.id);
    const order = await store("prepare", {
      offer: "linkedin",
      environment: "sandbox",
      phone: "9876543210",
      amount_minor: 1,
    });
    assert.equal(order.purchase.amount_minor, 15000);
    const duplicate = await store("prepare", {
      offer: "linkedin",
      environment: "sandbox",
      phone: "9876543210",
    });
    assert.equal(order.order_id, duplicate.order_id);
    assert.equal(order.purchase.id, duplicate.purchase.id);
    await assert.rejects(
      store("linkedin", {
        id: order.purchase.id,
        url: "https://www.linkedin.com/in/test",
      }),
      /public HTTPS/,
    );
    await identity(b.id);
    await assert.rejects(
      store("order", { order_id: order.order_id }),
      /not found/,
    );
    await assert.rejects(store("queue"), /staff/);
    const confirm = (extra = {}) =>
      rpc("ssg_store_confirm", {
        p_secret: "test-server-secret",
        p_order: order.order_id,
        p_environment: "sandbox",
        p_amount: 15000,
        p_currency: "INR",
        p_paid: true,
        ...extra,
      });
    await assert.rejects(confirm({ p_secret: "wrong" }), /Server verification/);
    await assert.rejects(confirm({ p_amount: 1 }), /mismatch/);
    await assert.rejects(confirm({ p_environment: "production" }), /mismatch/);
    await confirm();
    await confirm();
    await identity(a.id);
    const state = await store("state");
    assert.equal(state.purchases[0].status, "paid");
    assert.equal(state.purchases[0].fulfillment.status, "requested");
    await store("linkedin", {
      id: order.purchase.id,
      url: "https://www.linkedin.com/in/test",
      note: "Headline feedback please",
    });
    await assert.rejects(
      store("linkedin", {
        id: order.purchase.id,
        url: "https://evil.invalid/in/test",
      }),
      /public HTTPS/,
    );
    await identity(staff, "aal2");
    await store("fulfill", {
      id: order.purchase.id,
      status: "ready",
      feedback: "Improve the headline with your measurable Power BI outcomes.",
    });
    await identity(a.id);
    assert.equal(
      (await store("state")).purchases[0].fulfillment.status,
      "ready",
    );
    await db.exec("reset role");
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.course_store_fulfillments where purchase_id=$1",
          [order.purchase.id],
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.user_roles where user_id=$1",
          [a.id],
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.course_evidence where enrollment_id=$1 and status='approved'",
          [a.enrollment.id],
        )
      ).rows[0].n,
      0,
    );
  } finally {
    await db.close();
  }
});
test("Store opening uses the configured IST instant, appreciation is ₹50 and retries preserve one purchase", async () => {
  const { db, rpc, identity, learner, staff } = await courseTestDb();
  const store = (a, d = {}) =>
    rpc("ssg_course_store", { p_action: a, p_data: d });
  try {
    const a = await learner();
    await identity(staff, "aal2");
    await store("configure", { opens_at: "2099-12-20T00:00:00+05:30" });
    await identity(a.id);
    assert.equal((await store("state")).is_open, false);
    await assert.rejects(
      store("prepare", {
        offer: "internship",
        environment: "sandbox",
        phone: "9876543210",
      }),
      /20 December/,
    );
    const order = await store("prepare", {
      offer: "appreciation",
      environment: "sandbox",
      phone: "9876543210",
    });
    assert.equal(order.purchase.amount_minor, 5000);
    await rpc("ssg_store_confirm", {
      p_secret: "test-server-secret",
      p_order: order.order_id,
      p_environment: "sandbox",
      p_amount: 5000,
      p_currency: "INR",
      p_paid: false,
    });
    const retry = await store("prepare", {
      offer: "appreciation",
      environment: "sandbox",
      phone: "9876543210",
    });
    assert.equal(retry.purchase.id, order.purchase.id);
    assert.notEqual(retry.order_id, order.order_id);
    await identity(staff, "aal2");
    await store("configure", { opens_at: "2000-12-20T00:00:00+05:30" });
    await identity(a.id);
    assert.equal((await store("state")).is_open, true);
    await db.exec("reset role");
    assert.equal(
      Number(
        (
          await db.query(
            "select extract(epoch from internship_opens_at) as epoch from public.course_store_settings",
          )
        ).rows[0].epoch,
      ),
      Date.parse("2000-12-19T18:30:00Z") / 1000,
    );
  } finally {
    await db.close();
  }
});

test("Discount internship binds domain/batch and joins the existing approval path only after verified production payment", async () => {
  const t = await courseTestDb({ legacyStore: true }),
    { db, rpc, identity, staff } = t;
  const store = (a, d = {}) =>
    rpc("ssg_course_store", { p_action: a, p_data: d });
  try {
    const a = await t.learner("Internship Learner");
    await db.exec("reset role");
    const batch = (
      await db.query(
        "insert into public.batches(code,starts_at,opens_at,closes_at,capacity,published,registration_mode) values('STORE-TEST',now()+interval '3 days',now()-interval '1 day',now()+interval '1 day',2,true,'internal') returning id",
      )
    ).rows[0].id;
    const domain = (
      await db.query(
        "insert into public.internship_domains(slug,title,category,summary,duration,delivery,published,enrollment_enabled) values('store-test','Store Test Domain','Data','Test','1 month','Virtual',true,true) returning id",
      )
    ).rows[0].id;
    await identity(staff, "aal2");
    await store("configure", { opens_at: "2000-12-20T00:00:00+05:30" });
    await identity(a.id);
    const input = {
      offer: "internship",
      environment: "production",
      phone: "9876543210",
      batch_id: batch,
      domain_id: domain,
      institution: "Test College",
      degree: "BSc",
      academic_year: "2026",
      policies_accepted: true,
    };
    await assert.rejects(
      store("prepare", { ...input, policies_accepted: false }),
      /details/,
    );
    const first = await store("prepare", input),
      second = await store("prepare", input);
    assert.equal(first.purchase.amount_minor, 40000);
    assert.equal(first.purchase.id, second.purchase.id);
    assert.equal(first.purchase.application_id, second.purchase.application_id);
    await db.exec("reset role");
    assert.equal(
      (
        await db.query("select ssg_private.paid_approval($1) ok", [
          first.purchase.application_id,
        ])
      ).rows[0].ok,
      false,
    );
    await rpc("ssg_store_confirm", {
      p_secret: "test-server-secret",
      p_order: first.order_id,
      p_environment: "production",
      p_amount: 40000,
      p_currency: "INR",
      p_paid: true,
    });
    await rpc("ssg_store_confirm", {
      p_secret: "test-server-secret",
      p_order: first.order_id,
      p_environment: "production",
      p_amount: 40000,
      p_currency: "INR",
      p_paid: true,
    });
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.payments where application_id=$1",
          [first.purchase.application_id],
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query("select ssg_private.paid_approval($1) ok", [
          first.purchase.application_id,
        ])
      ).rows[0].ok,
      false,
    );
    await identity(staff, "aal2");
    assert.equal(
      (
        await db.query("select ssg_private.admin_write('approve',$1) result", [
          JSON.stringify({ id: first.purchase.application_id }),
        ])
      ).rows[0].result.status,
      "ok",
    );
    await db.exec("reset role");
    assert.equal(
      (
        await db.query("select ssg_private.paid_approval($1) ok", [
          first.purchase.application_id,
        ])
      ).rows[0].ok,
      true,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.user_roles where user_id=$1",
          [a.id],
        )
      ).rows[0].n,
      0,
    );
    await db.query(
      "insert into public.profiles(id,display_name,status) values($1,'Internship Learner','active') on conflict(id) do update set status='active'",
      [a.id],
    );
    await db.query(
      "insert into public.enrollments(user_id,application_id,batch_id,domain_id,status) values($1,$2,$3,$4,'active')",
      [a.id, first.purchase.application_id, batch, domain],
    );
    assert.equal(
      (
        await db.query(
          "select status from public.course_store_fulfillments where purchase_id=$1",
          [first.purchase.id],
        )
      ).rows[0].status,
      "ready",
    );
    const b = await t.learner("Sandbox Learner");
    const sandbox = await store("prepare", {
      ...input,
      environment: "sandbox",
    });
    assert.equal(sandbox.purchase.application_id, null);
    await db.exec("reset role");
    await db.query("update public.batches set published=false where id=$1", [
      batch,
    ]);
    await identity(b.id);
    await assert.rejects(
      store("prepare", { ...input, environment: "sandbox" }),
      /not available/,
    );
  } finally {
    await db.close();
  }
});

test("Appreciation letters require paid purchase, authorized staff, verified private PDF and scoped delivery", async () => {
  const t = await courseTestDb(),
    { db, rpc, identity, staff } = t;
  const store = (a, d = {}) =>
    rpc("ssg_course_store", { p_action: a, p_data: d });
  try {
    const a = await t.learner("Letter Learner"),
      b = await t.learner("Other Learner");
    await identity(a.id);
    const order = await store("prepare", {
      offer: "appreciation",
      environment: "sandbox",
      phone: "9876543210",
    });
    await assert.rejects(
      store("prepare_letter", { id: order.purchase.id, byte_size: 100 }),
      /staff/,
    );
    await rpc("ssg_store_confirm", {
      p_secret: "test-server-secret",
      p_order: order.order_id,
      p_environment: "sandbox",
      p_amount: 5000,
      p_currency: "INR",
      p_paid: true,
    });
    await identity(staff, "aal2");
    await assert.rejects(
      store("fulfill", { id: order.purchase.id, status: "ready" }),
      /Complete/,
    );
    const ticket = await store("prepare_letter", {
      id: order.purchase.id,
      byte_size: 100,
    });
    await db.query(
      "insert into storage.objects(bucket_id,name,metadata) values('course-store-letters',$1,$2)",
      [
        ticket.object_path,
        JSON.stringify({ size: 100, mimetype: "application/pdf" }),
      ],
    );
    await assert.rejects(
      rpc("ssg_store_finish_letter", { p_id: ticket.id, p_secret: "wrong" }),
      /Verified/,
    );
    await rpc("ssg_store_finish_letter", {
      p_id: ticket.id,
      p_secret: "test-server-secret",
    });
    await rpc("ssg_store_finish_letter", {
      p_id: ticket.id,
      p_secret: "test-server-secret",
    });
    await identity(a.id);
    assert.equal(
      (await store("state")).purchases[0].fulfillment.status,
      "ready",
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from storage.objects where bucket_id='course-store-letters'",
        )
      ).rows[0].n,
      1,
    );
    await assert.rejects(
      db.query("select * from public.course_store_fulfillments"),
      /permission/,
    );
    await identity(b.id);
    assert.equal((await store("state")).purchases.length, 0);
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from storage.objects where bucket_id='course-store-letters'",
        )
      ).rows[0].n,
      0,
    );
  } finally {
    await db.close();
  }
});
