import test from "node:test";
import assert from "node:assert/strict";
import { courseTestDb } from "./support/course-db.mjs";
import {
  normalizeLinkedinInput,
  normalizePhoneInput,
  registrationDetails,
  registrationErrors,
} from "../lib/course-registration.ts";
import {
  workspaceNavigation,
  workspaceHome,
  authTransitionPath,
  workspaceRedirect,
} from "../lib/navigation-model.ts";
const details = {
  name: "पर्थ शुक्ला",
  phone: "9876543210",
  country: "India",
  institution: "Test College",
  degree: "BSc",
  specialization: "Applied Analytics",
  academic_year: "2026–27",
  linkedin: "",
};
test("Signed-in learners stay in their course workspace until sign-out", () => {
  const course = {kind: "course", key: "learner"};
  const home = "/courses/power-bi-applied-analytics/portal";
  const registration = {kind: "registration", key: "learner"};
  for (const path of ["/", "/courses", "/internships", "/internships/data", "/verify", "/verify/id", "/login", "/register", "/admin", "/student", "/contact", "/privacy-policy"])
    assert.equal(workspaceRedirect(course, path), home, path);
  assert.equal(workspaceRedirect(course, home), null);
  assert.equal(workspaceRedirect(course, home.replace('/portal','/registration')),null);
  assert.equal(workspaceRedirect(registration, home), home.replace("/portal", "/registration"));
  assert.equal(workspaceRedirect(registration, "/privacy-policy"), null);
  for (const path of ["/courses/dataset", "/courses/evidence/123", "/courses/exam-file/123", "/courses/store-letter/123", home.replace("/portal", "/certificate"), "/auth/callback", "/auth/recovery", "/auth/session"])
    assert.equal(workspaceRedirect(course, path), null, path);
  assert.equal(workspaceRedirect(course, home + "-forged"), home);
  for (const kind of ["public", "loading"])
    assert.equal(workspaceRedirect({kind, key: kind}, "/courses"), null);
  assert.equal(workspaceRedirect({kind: "admin", key: "staff"}, "/courses"), "/admin");
  assert.equal(workspaceRedirect({kind: "admin", key: "staff"}, "/admin/courses"), null);
  assert.equal(workspaceRedirect({kind: "reviewer", key: "staff"}, "/verify"), "/staff/review");
});
test("Registration accepts exactly ten phone digits and Unicode names without optional LinkedIn", () => {
  assert.match(registrationErrors({...details,name:''}).name,/official certificate name/);
  assert.match(registrationErrors({...details,phone:'123'}).phone,/10 phone digits/);
  assert.deepEqual(registrationErrors(details),{});
  assert.equal(registrationDetails(details).phone, "9876543210");
  assert.equal(registrationDetails(details).name, details.name);
  assert.equal(normalizePhoneInput("+91 98765-43210"), "9876543210");
  assert.equal(normalizePhoneInput("+91 09876543210"), "9876543210");
  assert.equal(normalizePhoneInput("0091 9876543210"), "9876543210");
  assert.equal(normalizePhoneInput("09876543210"), "9876543210");
  assert.equal(normalizePhoneInput("98765432109"), "98765432109");
  assert.equal(
    registrationDetails({
      ...details,
      phone: normalizePhoneInput("98765432109"),
    }),
    null,
  );
  assert.equal(
    normalizeLinkedinInput("https://in.linkedin.com/in/test-user/?utm_source=share"),
    "https://www.linkedin.com/in/test-user",
  );
  assert.equal(
    normalizeLinkedinInput("https://m.linkedin.com/in/test-user/en/"),
    "https://www.linkedin.com/in/test-user",
  );
  assert.equal(
    normalizeLinkedinInput("https://www.linkedin.com/mwlite/in/test-user?trk=public"),
    "https://www.linkedin.com/in/test-user",
  );
  assert.equal(
    normalizeLinkedinInput("linkedin.com/in/test-user"),
    "https://www.linkedin.com/in/test-user",
  );
  for (const placeholder of ["", "NA", "N/A", "None", "nil", "-", "Don't have"]) {
    assert.equal(normalizeLinkedinInput(placeholder), "", placeholder);
  }
  assert.equal(
    registrationDetails({
      ...details,
      linkedin: normalizeLinkedinInput("https://evil.invalid/profile"),
    }),
    null,
  );
  for (const invalid of [
    { phone: "+919876543210" },
    { phone: "919876543210" },
    { phone: "987654321" },
    { phone: "98765432100" },
    { phone: "98765abc10" },
    { country: "" },
    { institution: "" },
    { degree: "" },
    { specialization: "" },
    { academic_year: "" },
    { linkedin: "https://evil.invalid/profile" },
  ])
    assert.equal(registrationDetails({ ...details, ...invalid }), null);
});

test("Course registration approves the account, permits corrections and never grants internship or staff roles",async()=>{
  const t=await courseTestDb();
  try {
    const l=await t.learner('Registration Correction',false);
    const reg=(action,data={})=>t.rpc('ssg_course_registration',{p_action:action,p_data:data});
    const state=await reg('state');assert.equal(state.enrollment_status,'approved');
    const payload={...details,accepted:true,policy_ids:state.policies.map(p=>p.id)};
    await assert.rejects(reg('complete',{...payload,name:'   '}),/official name/);
    await reg('complete',payload);
    const first=await reg('state');assert.equal(first.completed,true);
    const profile=()=>t.db.query('select status from public.profiles where id=$1',[l.id]);
    assert.equal((await profile()).rows[0].status,'active');
    await reg('complete',{...payload,country:'Canada',institution:'Corrected College',phone:'9123456780'});
    const corrected=await reg('state');assert.equal(corrected.profile.country,'Canada');assert.equal(corrected.profile.phone,'9123456780');
    assert.equal(corrected.profile.institution,'Corrected College');assert.equal(corrected.email,first.email);
    assert.equal((await t.db.query('select count(*)::int n from public.course_policy_acceptances where enrollment_id=$1',[l.enrollment.id])).rows[0].n,3);
    await t.db.exec('reset role');
    assert.equal((await t.db.query('select count(*)::int n from public.user_roles where user_id=$1',[l.id])).rows[0].n,0);
    assert.equal((await t.db.query('select count(*)::int n from public.enrollments where user_id=$1',[l.id])).rows[0].n,0);
    await t.db.query("insert into public.course_credentials(enrollment_id,certificate_name,document_number) values($1,$2,'SSG-PBI-LOCKED-TEST')",[l.enrollment.id,details.name]);
    await t.identity(l.id);assert.equal((await reg('state')).issued_name_locked,true);
    await assert.rejects(reg('complete',{...payload,name:'Changed issued name'}),/issued certificate name/);
    await reg('complete',{...payload,country:'India'});
    await t.db.exec('reset role');await t.db.query("update public.profiles set status='suspended' where id=$1",[l.id]);
    await t.identity(l.id);await assert.rejects(reg('complete',payload),/Google/);
  }finally{await t.db.close();}
});
test("Workspace navigation prioritizes staff, never selects public for a signed-in identity, and suppresses callbacks", () => {
  const base = {
    id: "test",
    roles: [],
    active: true,
    course: false,
    registered: false,
    internship: false,
    aal2: true,
  };
  assert.equal(workspaceNavigation(base).kind, "account");
  assert.equal(
    workspaceNavigation({ ...base, course: true }).kind,
    "registration",
  );
  assert.equal(
    workspaceNavigation({ ...base, course: true, registered: true }).kind,
    "course",
  );
  assert.equal(
    workspaceNavigation({
      ...base,
      roles: ["administrator"],
      course: true,
      registered: true,
    }).kind,
    "admin",
  );
  assert.equal(
    workspaceNavigation({ ...base, roles: ["reviewer"] }).kind,
    "reviewer",
  );
  assert.equal(
    workspaceNavigation({ ...base, roles: ["administrator"], aal2: false })
      .kind,
    "mfa",
  );
  assert.match(
    workspaceHome(workspaceNavigation({ ...base, course: true })),
    /registration$/,
  );
  assert.equal(authTransitionPath("/auth/callback"), true);
  assert.equal(authTransitionPath("/courses"), false);
});
test("Registration is atomic, records exact policy versions once, and gates course resources server-side", async () => {
  const t = await courseTestDb();
  const { db, rpc, identity, staff } = t;
  const register = (action, data = {}) =>
    rpc("ssg_course_registration", { p_action: action, p_data: data });
  try {
    const a = await t.learner(details.name, false),
      state = await register("state");
    assert.equal(state.completed, false);
    assert.equal(state.name, details.name);
    await assert.rejects(
      t.action("prepare_upload", {
        slot: "external_1",
        file_name: "test.pdf",
        mime_type: "application/pdf",
        byte_size: 10,
      }),
      /Confirm/,
    );
    await assert.rejects(t.exam("start"), /enrollment/);
    await assert.rejects(
      rpc("ssg_course_store", { p_action: "state", p_data: {} }),
      /enrollment/,
    );
    const payload = {
      ...details,
      email: "client-forged@example.invalid",
      user_id: staff,
      accepted: true,
      policy_ids: state.policies.map((p) => p.id),
    };
    await assert.rejects(
      register("complete", { ...payload, accepted: false }),
      /Accept/,
    );
    await assert.rejects(
      register("complete", { ...payload, phone: "123" }),
      /Check/,
    );
    for (const phone of ["987654321", "98765432100", "+919876543210", "98765abc10"])
      await assert.rejects(register("complete", { ...payload, phone }), /10-digit/);
    await assert.rejects(
      register("complete", {
        ...payload,
        policy_ids: payload.policy_ids.slice(0, 2),
      }),
      /Policy versions/,
    );
    assert.equal((await register("state")).completed, false);
    await register("complete", payload);
    await register("complete", payload);
    const saved = await register("state");
    assert.equal(saved.completed, true);
    assert.equal(saved.profile.linkedin, null);
    assert.equal(saved.profile.phone, "9876543210");
    assert.notEqual(saved.email, "client-forged@example.invalid");
    const records = await db.query(
      "select * from public.course_policy_acceptances where enrollment_id=$1",
      [a.enrollment.id],
    );
    assert.equal(records.rows.length, 3);
    assert.ok(records.rows.every((r) => r.accepted_at));
    await db.exec("reset role");
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.user_roles where user_id=$1",
          [a.id],
        )
      ).rows[0].n,
      0,
    );
    const b = await t.learner("Other Learner", false);
    assert.equal((await register("state")).completed, false);
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.course_policy_acceptances",
        )
      ).rows[0].n,
      0,
    );
    await assert.rejects(
      db.query("update public.profiles set status='active' where id=$1", [
        b.id,
      ]),
      /permission/,
    );
    await identity(staff, "aal2");
    await assert.rejects(register("state"), /Staff/);
    await identity(a.id);
    assert.equal((await register("state")).completed, true);
  } finally {
    await db.close();
  }
});
test("Changed policies reject stale consent without saving partial details", async () => {
  const t = await courseTestDb();
  const { db, rpc } = t;
  const reg = (a, d = {}) =>
    rpc("ssg_course_registration", { p_action: a, p_data: d });
  try {
    const learner = await t.learner("Policy Learner", false),
      old = await reg("state");
    await db.exec("reset role");
    await db.exec(
      "update public.policy_versions set published_at=null where kind='privacy';insert into public.policy_versions(kind,version,body,published_at) values('privacy','2026-12-11','Changed local test policy',now())",
    );
    await t.identity(learner.id);
    await assert.rejects(
      reg("complete", {
        ...details,
        accepted: true,
        policy_ids: old.policies.map((p) => p.id),
      }),
      /Policy versions changed/,
    );
    assert.equal((await reg("state")).completed, false);
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.profiles where id=$1",
          [learner.id],
        )
      ).rows[0].n,
      0,
    );
  } finally {
    await db.close();
  }
});
