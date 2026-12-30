import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { taskChecks } from "../../lib/course-tasks.ts";
export async function courseTestDb({
  legacyStore = false,
  skipExternal2 = false,
} = {}) {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create table auth.identities(user_id uuid,provider text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb,created_at timestamptz default clock_timestamp());
 alter table storage.objects enable row level security;grant usage on schema auth,storage to authenticated,anon;grant select,insert,delete,update on storage.objects to authenticated;`);
  for (const file of [
    "20261202193117_ssg_foundation.sql",
    "20261210124822_power_bi_course_portal.sql",
    "20261210130111_course_upload_limit.sql",
    "20261210155226_course_submission_versions.sql",
    "20261210184907_power_bi_assessment_credentials.sql",
    "20261210193614_course_optional_store.sql",
    "20261210205652_course_registration_navigation.sql",
    "20261211000100_course_ten_digit_phone.sql",
    "20261210214158_replace_first_power_bi_course.sql",
    "20261211000200_admin_course_student_directory.sql",
    "20261221000100_exam_release_readiness.sql",
    "20261221000200_published_results_leaderboard.sql",
    "20261221000300_grade_publication_guard.sql",
    "20261221000400_course_enrollment_approval.sql",
    ...(skipExternal2 ? [] : ["20261230203000_replace_second_power_bi_course.sql"]),
  ]) {
    if (legacyStore && file.endsWith("course_optional_store.sql"))
      await db.exec(
        `create function ssg_private.paid_approval(app uuid) returns boolean language sql stable as $$select false$$;
         alter table public.payments add column review_status text default 'pending';
         alter table public.batches add column domain_capacity integer;
         create table ssg_private.cashfree_orders(id uuid,payment_id uuid,status text);
         create table ssg_private.cashfree_events(order_id uuid,status text,provider_payment_id text);
         create function ssg_private.domain_seats_taken(uuid,uuid,boolean) returns bigint language sql stable as $$select 0::bigint$$;
         -- Focused fixture of the inspected live approval-payment query, not the complete onboarding service.
         create function ssg_private.admin_write(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
         declare target uuid:=(p_data->>'id')::uuid; payment public.payments;
         begin
          if not ssg_private.course_admin() then return '{"status":"denied"}'; end if;
          select p.* into payment from public.payments p join ssg_private.cashfree_orders o on o.payment_id=p.id
           where p.application_id=target and p.status='paid' and p.review_status='verified'
           and p.amount_minor=50000 and p.currency='INR' and o.status='paid'
           and exists(select from ssg_private.cashfree_events event where event.order_id=o.id and event.status='paid' and event.provider_payment_id=p.provider_reference)
           limit 1 for update of p;
          if payment.id is null then return '{"status":"unpaid"}'; end if;
          update public.applications set status='approved' where id=target;
          return '{"status":"ok"}';
         end $$;`,
      );
    await db.exec(await fs.readFile("supabase/migrations/" + file, "utf8"));
  }
  await db.exec(
    "insert into ssg_private.gateway_credentials values(pg_catalog.sha256(pg_catalog.convert_to('test-server-secret','UTF8')))",
  );
  await db.exec(
    "insert into public.policy_versions(kind,version,body,published_at) select k,'2026-12-03','Local test policy only', '2026-12-03T10:00:00Z' from unnest(array['privacy','refund','terms']) k",
  );
  const user = async (role) => {
    const id = randomUUID();
    await db.exec("reset role");
    await db.query("insert into auth.users values($1,$2,now())", [
      id,
      `${id}@example.invalid`,
    ]);
    await db.query("insert into auth.identities values($1,'google')", [id]);
    if (role) {
      await db.query(
        "insert into public.profiles(id,display_name,status) values($1,'Test Staff','active')",
        [id],
      );
      await db.query(
        "insert into public.user_roles(user_id,role) values($1,$2)",
        [id, role],
      );
    }
    return id;
  };
  async function identity(id, aal = "aal1") {
    await db.exec("reset role");
    await db.query(
      "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
      [id, JSON.stringify({ sub: id, aal, amr: [{ method: "oauth" }] })],
    );
    await db.exec("set role authenticated");
  }
  const staff = await user("administrator"),
    marker = await user("reviewer");
  const rpc = async (name, args) =>
    (
      await db.query(
        `select public.${name}(${Object.keys(args)
          .map((_, i) => "$" + (i + 1))
          .join(",")}) result`,
        Object.values(args).map((v) =>
          typeof v === "object" ? JSON.stringify(v) : v,
        ),
      )
    ).rows[0].result;
  const action = (a, data = {}) =>
    rpc("ssg_course_action", { p_action: a, p_data: data });
  const exam = (a, data = {}) => rpc("ssg_exam", { p_action: a, p_data: data });
  const staffAction = (a, data = {}) =>
    rpc("ssg_exam_staff", { p_action: a, p_data: data });
  let bank;
  try {
    bank = JSON.parse(
      await fs.readFile(".private/power-bi-question-bank.json", "utf8"),
    );
  } catch {
    bank = Object.entries({
      power_query: 6,
      modeling: 6,
      dax: 8,
      visual_design: 6,
      interpretation: 4,
    }).flatMap(([topic, n]) =>
      Array.from({ length: n }, (_, i) => ({
        code: `TEST-${topic}-${i}`,
        topic,
        prompt: `Test-only question ${topic} ${i}: choose the fixture answer.`,
        choices: ["Fixture A", "Fixture B", "Fixture C", "Fixture D"],
        correct_answer: i % 4,
      })),
    );
  }
  await identity(staff, "aal2");
  await staffAction("import_bank", { questions: bank });
  async function learner(name = "पर्थ शुक्ला", registered = true) {
    const id = await user();
    await identity(id);
    const e = await action("enroll");
    await action("name", { name, confirm_name: name, confirmed: true });
    if (registered) {
      const state = await rpc("ssg_course_registration", {
        p_action: "state",
        p_data: {},
      });
      await rpc("ssg_course_registration", {
        p_action: "complete",
        p_data: {
          name,
          phone: "9876543210",
          country: "India",
          institution: "Test College",
          degree: "BSc",
          specialization: "Analytics",
          academic_year: "2026",
          linkedin: "",
          accepted: true,
          policy_ids: state.policies.map((p) => p.id),
        },
      });
    }
    return { id, enrollment: e };
  }
  async function approveAll(learner) {
    await db.exec("reset role");
    await db.query(
      "insert into public.course_datasets(course_id,classroom_path,original_path,classroom_sha256,original_sha256,description,approved_at,approved_by) values($1,'classroom/test.xlsx','staff/test.xlsx','test','test','Test classroom',now(),$2) on conflict do nothing",
      [learner.enrollment.course_id, staff],
    );
    for (const slot of [
      "external_1",
      "external_2",
      "practical_1",
      "practical_2",
      "practical_3",
    ]) {
      await identity(learner.id);
      const mime = slot.startsWith("external")
        ? "application/pdf"
        : "application/octet-stream";
      const t = await action("prepare_upload", {
        slot,
        file_name: slot.startsWith("external")
          ? "certificate.pdf"
          : slot + ".pbix",
        byte_size: 100,
        mime_type: mime,
        dax_query: 'EVALUATE ROW("Total",[Total Employees])',
        validation_note: "I reconciled the status totals with distinct keys.",
        findings:
          "1. A finding supported by the report.\n2. Another supported workforce finding.",
      });
      await db.query(
        "insert into storage.objects(bucket_id,name,metadata) values('course-evidence',$1,$2)",
        [t.object_path, JSON.stringify({ size: 100, mimetype: mime })],
      );
      await rpc("ssg_course_finish", {
        p_ticket: t.id,
        p_secret: "test-server-secret",
      });
      const ev = (
        await db.query(
          "select * from public.course_evidence where enrollment_id=$1 and slot=$2",
          [learner.enrollment.id, slot],
        )
      ).rows[0];
      await identity(marker, "aal2");
      await action("review", {
        id: ev.id,
        submission_id: ev.current_version_id,
        status: "approved",
        checklist: Object.fromEntries(
          Object.keys(taskChecks(slot)).map((k) => [k, true]),
        ),
      });
    }
    await identity(learner.id);
  }
  return {
    db,
    staff,
    marker,
    user,
    identity,
    rpc,
    action,
    exam,
    staffAction,
    learner,
    approveAll,
    bank,
  };
}
