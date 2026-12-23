"use client";

import { useState } from "react";

import {
  InternshipForm,
  InternshipField,
  InternshipUpload,
} from "@/components/internship-portal";

import {
  internshipDate,
  type InternshipSubmission,
  type InternshipCredential,
  type Meeting,
  type Opportunity,
  type Contribution,
} from "@/lib/internship-model";

type Named = {
  id: string;

  title: string;

  slug: string;

  summary: string;

  published: boolean;
};

type Batch = {
  id: string;

  code: string;

  starts_at: string;

  ends_at: string | null;

  opens_at: string;

  closes_at: string;

  capacity: number;

  internship_issue_after: string | null;

  published: boolean;
};

type Student = {
  id: string;

  name: string;

  email: string;

  student_id: string;

  domain_id: string;

  batch_id: string;

  eligibility: {
    eligible: boolean;

    weeks_approved: number;

    credentials_verified: number;

    reasons: string[];
  };
};

type Queue = InternshipSubmission & {
  requirements: {
    id: string;

    title: string;

    instructions: string;

    required_fields: string[];
  }[];

  late: boolean;

  week: number;

  name: string;

  student_id: string;

  latest: boolean;
};

export type InternshipAdminState = {
  status: string;

  audit: {
    id: string;
    action: string;
    actor_id: string;
    entity_id: string;
    created_at: string;
  }[];

  admin: boolean;
  intake: {
    id: string;
    legal_name: string;
    email: string;
    phone: string;
    country: string;
    institution: string;
    degree: string;
    academic_year: string;
    status: string;
    domain_id: string;
    batch_id: string;
    student_id: string | null;
    payments: {
      id: string;
      amount_minor: number;
      currency: string;
      status: string;
      review_status: string;
      provider_environment: string;
    }[];
  }[];

  domains: Named[];

  batches: Batch[];

  weeks: {
    id: string;

    batch_id: string;

    domain_id: string;

    week: number;

    title: string;

    task_requirements: unknown[];

    due_at: string;

    published_at: string | null;

    deadline_policy: string;
  }[];

  options: {
    id: string;

    domain_id: string;

    title: string;

    issuer: string;

    url: string;

    description: string;

    active: boolean;
  }[];

  templates: {
    kind: string;

    version: string;

    body: string;

    signatory: string;

    approved_at: string;

    active: boolean;
  }[];

  opportunities: Opportunity[];

  metrics: { students: number; completed: number };

  total: number;

  students: Student[];

  queue: Queue[];

  credentials: (InternshipCredential & {
    name: string;

    expected_title: string;

    issuer: string;

    latest: boolean;
  })[];

  files: { id: string; name: string }[];

  meetings: Meeting[];

  contributions: Contribution[];
};

const ist = (value: string | null | undefined) =>
  value
    ? new Date(new Date(value).getTime() + 19800000).toISOString().slice(0, 16)
    : "";

function Review({
  action,

  id,

  options,

  onSaved,
}: {
  action: string;

  id: string;

  options: string[];

  onSaved: () => void;
}) {
  return (
    <InternshipForm
      action={action}
      data={{ id }}
      onSaved={onSaved}
      label="Record decision"
    >
      <label>
        Decision
        <select name="decision">
          {options.map((o) => (
            <option key={o} value={o}>
              {o.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </label>

      <InternshipField
        name="feedback"
        label="Student-visible feedback / reason"
        type="textarea"
        required
      />
    </InternshipForm>
  );
}

export function InternshipAdmin({
  initial,
}: {
  initial: InternshipAdminState;
}) {
  const [state, setState] = useState(initial),
    [tab, setTab] = useState("Overview"),
    [error, setError] = useState(""),
    [offset, setOffset] = useState(0),
    [resourcePath, setResourcePath] = useState(""),
    [filter, setFilter] = useState({
      q: "",

      domain: "",

      batch: "",

      week: "",

      state: "",
    });

  async function refresh(next = offset) {
    try {
      const q = new URLSearchParams({
          ...filter,

          staff: "1",

          offset: String(next),
        }),
        r = await fetch("/api/internship?" + q, { cache: "no-store" }),
        data = await r.json();

      if (!r.ok || data.status !== "ok")
        throw Error("Could not load internship operations.");

      setState(data);

      setOffset(next);

      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retry.");
    }
  }

  const saved = () => void refresh(),
    tabs = state.admin
      ? [
          "Overview",

          "Students",
          "Enrollment & payments",

          "Weekly tasks",

          "Learning resources",

          "Submissions",

          "External credentials",

          "Meetings",

          "Contributions",

          "Domains & cohorts",

          "Document templates",

          "Audit trail",
        ]
      : ["Overview", "Submissions", "External credentials", "Meetings"];

  const domainSelect = (
      <label>
        Domain
        <select name="domain" required>
          {state.domains.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
      </label>
    ),
    batchSelect = (
      <label>
        Cohort
        <select name="batch" required>
          {state.batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code}
            </option>
          ))}
        </select>
      </label>
    );

  return (
    <div className="internship-content">
      <p className="eyebrow">INTERNSHIP EXECUTION</p>

      <h1>Internship operations</h1>

      <nav
        className="internship-actions"
        aria-label="Internship administration"
      >
        {tabs.map((t) => (
          <button
            className="button button-outline"
            aria-current={tab === t ? "page" : undefined}
            key={t}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>

      <form
        className="internship-form"
        onSubmit={(e) => {
          e.preventDefault();

          void refresh(0);
        }}
      >
        <div className="internship-grid">
          <label>
            Learner name or email
            <input
              value={filter.q}
              onChange={(e) => setFilter({ ...filter, q: e.target.value })}
            />
          </label>

          <label>
            Domain
            <select
              value={filter.domain}
              onChange={(e) => setFilter({ ...filter, domain: e.target.value })}
            >
              <option value="">All domains</option>

              {state.domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </label>

          <label>
            Cohort
            <select
              value={filter.batch}
              onChange={(e) => setFilter({ ...filter, batch: e.target.value })}
            >
              <option value="">All cohorts</option>

              {state.batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code}
                </option>
              ))}
            </select>
          </label>

          <label>
            Week
            <select
              value={filter.week}
              onChange={(e) => setFilter({ ...filter, week: e.target.value })}
            >
              <option value="">All weeks</option>

              {[1, 2, 3, 4].map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>

          <label>
            Status
            <select
              value={filter.state}
              onChange={(e) => setFilter({ ...filter, state: e.target.value })}
            >
              <option value="">All statuses</option>

              {[
                "submitted",

                "under_review",

                "approved",

                "verified",

                "revision_required",

                "rejected",
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>

        <button className="button">Apply filters / refresh</button>

        {state.admin && (
          <a
            className="button button-outline"
            href={
              "/admin/internships/export?" +
              new URLSearchParams({ ...filter, offset: String(offset) })
            }
          >
            Export filtered page CSV
          </a>
        )}
      </form>

      {error && <p role="alert">{error}</p>}

      {tab === "Overview" && (
        <>
          <div className="internship-grid">
            <article className="card">
              <h2>{state.metrics.students}</h2>

              <p>Registered internship students</p>
            </article>

            <article className="card">
              <h2>{state.metrics.completed}</h2>

              <p>Students with issued final completion certificates</p>
            </article>
          </div>

          <article className="card">
            <h2>Release and curriculum checks</h2>

            <p>
              New registrations: ₹1,000 INR. Historical paid orders retain their
              recorded amounts.
            </p>

            <p>
              The January 2027 roadmap is a draft. Verify registration dates,
              publish all four weeks per domain and add approved external
              credential options before opening it. The December cohort has no
              confirmed completion date and remains unchanged.
            </p>

            <p>
              Final documents need all four approved weeks, three verified
              external credentials, at least 28 days, the cohort completion
              date, the global 1 February 2027 date and three approved
              templates.
            </p>
          </article>
        </>
      )}

      {tab === "Enrollment & payments" && (
        <>
          {state.intake.length ? (
            state.intake.map((a) => (
              <article className="card" key={a.id}>
                <h2>{a.legal_name}</h2>
                <p>
                  {a.email} · {a.phone} · {a.country}
                </p>
                <p>
                  {a.institution} · {a.degree} · {a.academic_year}
                </p>
                <p>
                  {state.domains.find((d) => d.id === a.domain_id)?.title} ·{" "}
                  {state.batches.find((b) => b.id === a.batch_id)?.code}
                </p>
                <p>
                  Application: {a.status} · Allotted ID:{" "}
                  {a.student_id ?? "Not provisioned"}
                </p>
                {a.payments.map((p) => (
                  <section key={p.id}>
                    <p>
                      ₹{(p.amount_minor / 100).toLocaleString("en-IN")}{" "}
                      {p.currency} · Provider: {p.status} · Staff review:{" "}
                      {p.review_status} · {p.provider_environment}
                    </p>
                    {p.status === "paid" && p.review_status !== "verified" && (
                      <InternshipForm
                        action="legacy_admin"
                        data={{
                          id: p.id,
                          operation: "review-payment",
                          decision: "verified",
                        }}
                        onSaved={saved}
                        label="Approve payment review"
                      >
                        <InternshipField
                          name="notes"
                          label="Verification review notes"
                          required
                        />
                      </InternshipForm>
                    )}
                  </section>
                ))}
                {a.status !== "approved" && (
                  <InternshipForm
                    action="legacy_admin"
                    data={{ id: a.id, operation: "approve" }}
                    onSaved={saved}
                    label="Approve verified enrollment"
                  >
                    <p>
                      Requires verified payment and accepted policies. This
                      action does not fabricate a payment.
                    </p>
                  </InternshipForm>
                )}
                {a.status === "approved" && (
                  <InternshipForm
                    action="provision_account"
                    data={{ id: a.id }}
                    onSaved={saved}
                    label="Provision allotted account"
                  >
                    <p>
                      A new learner receives a secure activation email to set a
                      password. Existing identities keep their account and
                      password.
                    </p>
                  </InternshipForm>
                )}
              </article>
            ))
          ) : (
            <p className="card">No applications match these filters.</p>
          )}
        </>
      )}
      {tab === "Students" && (
        <>
          {state.students.length ? (
            state.students.map((s) => (
              <article className="card" key={s.id}>
                <h2>{s.name}</h2>

                <p>
                  {s.email} · {s.student_id}
                </p>

                <p>
                  {state.domains.find((d) => d.id === s.domain_id)?.title} ·{" "}
                  {state.batches.find((b) => b.id === s.batch_id)?.code}
                </p>

                <p>
                  {s.eligibility.weeks_approved}/4 weeks approved ·{" "}
                  {s.eligibility.credentials_verified}/3 credentials verified
                </p>

                <ul>
                  {s.eligibility.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>

                <InternshipForm
                  action="config_clearance"
                  data={{ enrollment: s.id }}
                  label="Record administrative clearance"
                  onSaved={saved}
                >
                  <InternshipField
                    name="reason"
                    label="Clearance reason"
                    required
                  />
                </InternshipForm>

                <InternshipForm
                  action="config_reissue"
                  data={{ enrollment: s.id }}
                  label="Authorize corrected reissuance"
                  onSaved={saved}
                >
                  <InternshipField
                    name="name"
                    label="Corrected official name"
                    value={s.name}
                    required
                  />

                  <InternshipField
                    name="reason"
                    label="Correction reason (revokes previous final documents)"
                    required
                  />
                </InternshipForm>
              </article>
            ))
          ) : (
            <p className="card">
              No internship enrollments match these filters.
            </p>
          )}
        </>
      )}

      {tab === "Weekly tasks" && (
        <>
          <p>
            One structured weekly submission per learner per week. Configure
            task evidence within that submission. Existing submitted versions
            retain their requirements.
          </p>

          <details className="card">
            <summary>Create a weekly group</summary>

            <InternshipForm
              action="config_week"
              label="Save weekly group"
              onSaved={saved}
            >
              {domainSelect}

              {batchSelect}

              <InternshipField
                name="week"
                label="Week (1–4)"
                type="number"
                required
              />

              <InternshipField name="title" label="Weekly title" required />

              <InternshipField
                name="due_ist"
                label="Deadline (IST)"
                type="datetime-local"
                required
              />

              <label>
                Task requirements (JSON array)
                <textarea
                  name="tasks_json"
                  rows={12}
                  required
                  defaultValue={JSON.stringify(
                    [
                      {
                        id: "task-1",

                        title: "Practical task",

                        instructions:
                          "Add the approved domain-specific task instructions and expected deliverables.",

                        required: true,

                        required_fields: [
                          "explanation",

                          "methodology",

                          "results",

                          "files",
                        ],
                      },
                    ],

                    null,

                    2,
                  )}
                />
              </label>

              <p>
                Supported evidence: explanation, methodology, results, testing,
                github, demo, linkedin, drive, video, files. Each task needs a
                unique stable id, title and instructions.
              </p>

              <label className="internship-checkbox">
                <input type="checkbox" name="published" />
                Publish to students
              </label>

              <label className="internship-checkbox">
                <input type="checkbox" name="late_allowed" />
                Accept late submissions
              </label>
            </InternshipForm>
          </details>

          {state.weeks.map((w) => (
            <details className="card" key={w.id}>
              <summary>
                {state.domains.find((d) => d.id === w.domain_id)?.title} ·{" "}
                {state.batches.find((b) => b.id === w.batch_id)?.code} · Week{" "}
                {w.week} · {w.published_at ? "Published" : "Draft"}
              </summary>

              <InternshipForm
                action="config_week"
                data={{ batch: w.batch_id, domain: w.domain_id, week: w.week }}
                onSaved={saved}
              >
                <InternshipField
                  name="title"
                  label="Weekly title"
                  value={w.title}
                  required
                />

                <InternshipField
                  name="due_ist"
                  label="Deadline (IST)"
                  type="datetime-local"
                  value={ist(w.due_at)}
                  required
                />

                <label>
                  Task requirements (JSON array)
                  <textarea
                    name="tasks_json"
                    rows={14}
                    defaultValue={JSON.stringify(w.task_requirements, null, 2)}
                    required
                  />
                </label>

                <label className="internship-checkbox">
                  <input
                    type="checkbox"
                    name="published"
                    defaultChecked={Boolean(w.published_at)}
                  />
                  Published
                </label>

                <label className="internship-checkbox">
                  <input
                    type="checkbox"
                    name="late_allowed"
                    defaultChecked={w.deadline_policy === "flexible"}
                  />
                  Accept late submissions
                </label>
              </InternshipForm>
            </details>
          ))}
        </>
      )}

      {tab === "Learning resources" && (
        <section className="card">
          <h2>Publish a protected learning resource</h2>

          <p>
            Upload a PDF, or provide an approved official learning URL.
            Resources follow the selected domain and cohort permissions.
          </p>

          <InternshipUpload
            enrollment="staff"
            mode="resource"
            onUploaded={setResourcePath}
          />

          <InternshipForm
            action="curriculum_resource"
            data={{
              path: resourcePath || null,

              state: "published",

              category: "guide",
            }}
            onSaved={saved}
          >
            {domainSelect}

            {batchSelect}

            <InternshipField name="title" label="Resource title" required />

            <InternshipField
              name="description"
              label="Instructions"
              type="textarea"
            />

            <InternshipField
              name="url"
              label="Official resource URL (leave blank when uploading PDF)"
              type="url"
            />

            <p>
              {resourcePath
                ? "Protected PDF uploaded."
                : "Provide a PDF or an official learning URL."}
            </p>
          </InternshipForm>
        </section>
      )}

      {tab === "Submissions" && (
        <>
          {state.queue.length ? (
            state.queue.map((s) => (
              <article className="card" key={s.id}>
                <h2>
                  {s.name} · Week {s.week}
                </h2>

                <p>
                  {s.student_id} · Version {s.attempt} ·{" "}
                  {s.status.replaceAll("_", " ")} ·{" "}
                  {s.latest ? "Current" : "Historical version"} |{" "}
                  {s.late ? "Late submission" : "Within deadline"} ·{" "}
                  {internshipDate(s.submitted_at)}
                </p>

                <p>
                  Originality declaration accepted:{" "}
                  {internshipDate(s.originality_accepted_at)}
                </p>

                {Object.entries(s.task_evidence).map(([id, e]) => (
                  <section key={id}>
                    <h3>
                      {s.requirements.find((t) => t.id === id)?.title ?? id}
                    </h3>

                    <p>
                      {s.requirements.find((t) => t.id === id)?.instructions}
                    </p>

                    <p>
                      Review checklist:{" "}
                      {s.requirements

                        .find((t) => t.id === id)

                        ?.required_fields.join(", ")}
                    </p>

                    {Object.entries(e)

                      .filter(([k]) => k !== "files")

                      .map(([k, v]) => (
                        <p key={k}>
                          <strong>{k}:</strong> {String(v)}
                        </p>
                      ))}

                    {e.files?.map((file) => (
                      <p key={file}>
                        <a href={"/student/file/" + file}>
                          Download private evidence
                        </a>
                      </p>
                    ))}
                  </section>
                ))}

                {s.reviews.map((r, i) => (
                  <p key={i}>
                    {r.status}: {r.feedback} · {internshipDate(r.reviewed_at)}
                  </p>
                ))}

                {s.latest && (
                  <Review
                    action="review"
                    id={s.id}
                    options={
                      s.status === "approved"
                        ? ["revision_required"]
                        : [
                            "under_review",

                            "approved",

                            "revision_required",

                            "rejected",
                          ]
                    }
                    onSaved={saved}
                  />
                )}
              </article>
            ))
          ) : (
            <p className="card">No submissions match these filters.</p>
          )}
        </>
      )}

      {tab === "External credentials" && (
        <>
          {state.admin && (
            <details className="card">
              <summary>Add an approved external credential option</summary>

              <InternshipForm action="config_option" onSaved={saved}>
                {domainSelect}

                <InternshipField
                  name="title"
                  label="Expected credential title"
                  required
                />

                <InternshipField
                  name="issuer"
                  label="External issuer"
                  required
                />

                <InternshipField
                  name="url"
                  label="Official learning link"
                  type="url"
                  required
                />

                <InternshipField
                  name="description"
                  label="Completion guidance"
                  type="textarea"
                />

                <label className="internship-checkbox">
                  <input type="checkbox" name="active" defaultChecked />
                  Active
                </label>
              </InternshipForm>
            </details>
          )}

          {state.admin &&
            state.options.map((o) => (
              <details className="card" key={o.id}>
                <summary>
                  {o.title} · {o.issuer} · {o.active ? "Active" : "Inactive"}
                </summary>

                <InternshipForm
                  action="config_option"
                  data={{ id: o.id, domain: o.domain_id }}
                  onSaved={saved}
                >
                  <InternshipField
                    name="title"
                    label="Title"
                    value={o.title}
                    required
                  />

                  <InternshipField
                    name="issuer"
                    label="Issuer"
                    value={o.issuer}
                    required
                  />

                  <InternshipField
                    name="url"
                    label="Official link"
                    type="url"
                    value={o.url}
                    required
                  />

                  <InternshipField
                    name="description"
                    label="Guidance"
                    type="textarea"
                    value={o.description}
                  />

                  <label className="internship-checkbox">
                    <input
                      name="active"
                      type="checkbox"
                      defaultChecked={o.active}
                    />
                    Active
                  </label>
                </InternshipForm>
              </details>
            ))}

          {state.credentials.length ? (
            state.credentials.map((c) => (
              <article className="card" key={c.id}>
                <h2>{c.name}</h2>

                <p>
                  Expected: {c.expected_title} · {c.issuer}
                </p>

                <p>
                  Submitted name: {c.learner_name} · Completed {c.completed_on}{" "}
                  · ID: {c.credential_id || "Not supplied"}
                </p>

                <p>
                  Version {c.version} · {c.status.replaceAll("_", " ")} ·{" "}
                  {c.latest ? "Current" : "Historical"}
                </p>

                <a href={"/student/file/" + c.file_id}>
                  Download private evidence
                </a>

                {c.verification_url && (
                  <p>
                    <a
                      href={c.verification_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Issuer verification ↗
                    </a>
                  </p>
                )}

                <p>{c.feedback}</p>

                <p>
                  Check learner name, course title, issuer, completion details
                  and any verification link. Verify that this is a distinct
                  credential.
                </p>

                {c.latest && (
                  <Review
                    action="review_credential"
                    id={c.id}
                    options={
                      c.status === "verified"
                        ? ["revision_required"]
                        : [
                            "under_review",

                            "verified",

                            "revision_required",

                            "rejected",
                          ]
                    }
                    onSaved={saved}
                  />
                )}
              </article>
            ))
          ) : (
            <p className="card">
              No credential submissions match these filters.
            </p>
          )}
        </>
      )}

      {tab === "Meetings" && (
        <>
          {state.meetings.length ? (
            state.meetings.map((m) => (
              <article className="card" key={m.id}>
                <h2>{m.subject}</h2>

                <p>
                  Enrollment: {m.id} · Week {m.week} · {m.task}
                </p>

                <p>
                  {m.problem}
                  <br />
                  Tried: {m.tried}
                  <br />
                  Issue: {m.issue}
                  <br />
                  Expected: {m.expected}
                  <br />
                  Actual: {m.actual}
                </p>

                <p>{m.notes}</p>

                {m.evidence && (
                  <a
                    href={m.evidence}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Evidence
                  </a>
                )}

                <p>
                  Requested {internshipDate(m.preferred_at)} ·{" "}
                  {m.status.replaceAll("_", " ")}
                </p>

                <InternshipForm
                  action="meeting_review"
                  data={{ id: m.id }}
                  onSaved={saved}
                  label="Update meeting"
                >
                  <label>
                    Status
                    <select name="decision">
                      {[
                        "awaiting_confirmation",

                        "confirmed",

                        "rescheduling_requested",

                        "completed",

                        "cancelled",
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>

                  <InternshipField
                    name="mentor"
                    label="Assigned mentor"
                    value={m.mentor ?? ""}
                  />

                  <InternshipField
                    name="confirmed_at_ist"
                    label="Confirmed date/time (IST)"
                    type="datetime-local"
                    value={ist(m.confirmed_at)}
                  />

                  <InternshipField
                    name="meet_url"
                    label="Actual Google Meet URL"
                    type="url"
                    value={m.meet_url ?? ""}
                  />

                  <InternshipField
                    name="feedback"
                    label="Student-visible message"
                    type="textarea"
                    required
                  />
                </InternshipForm>
              </article>
            ))
          ) : (
            <p className="card">No meeting requests.</p>
          )}
        </>
      )}

      {tab === "Contributions" && (
        <>
          <details className="card">
            <summary>Publish voluntary paid work</summary>

            <InternshipForm action="config_opportunity" onSaved={saved}>
              <InternshipField name="title" label="Title" required />

              <InternshipField
                name="description"
                label="Description"
                type="textarea"
                required
              />

              <InternshipField name="skills" label="Required skills" required />

              <InternshipField
                name="deliverables"
                label="Expected deliverables"
                type="textarea"
                required
              />

              <InternshipField
                name="eligibility"
                label="Eligibility"
                required
              />

              <InternshipField
                name="compensation"
                label="Compensation and payment terms"
                type="textarea"
                required
              />

              <InternshipField
                name="positions"
                label="Available positions"
                type="number"
                required
              />

              <InternshipField
                name="apply_by_ist"
                label="Application deadline (IST)"
                type="datetime-local"
                required
              />

              <InternshipField
                name="work_by_ist"
                label="Work deadline (IST)"
                type="datetime-local"
                required
              />

              <label className="internship-checkbox">
                <input name="published" type="checkbox" />
                Publish
              </label>
            </InternshipForm>
          </details>

          {state.opportunities.map((o) => (
            <article className="card" key={o.id}>
              <h2>{o.title}</h2>

              <p>{o.description}</p>

              <p>
                {o.compensation} · {o.published ? "Published" : "Draft"}
              </p>
            </article>
          ))}

          {state.contributions.map((c) => (
            <article className="card" key={c.id}>
              <h2>
                {
                  state.opportunities.find((o) => o.id === c.opportunity_id)
                    ?.title
                }
              </h2>

              <p>
                Enrollment: {c.enrollment_id} · {c.status}
              </p>

              <p>
                {c.reason}

                <br />

                {c.skills}

                <br />

                {c.experience}

                <br />

                {c.availability}
              </p>

              {c.portfolio && (
                <a href={c.portfolio} target="_blank" rel="noopener noreferrer">
                  Portfolio ↗
                </a>
              )}

              <p className="internship-preline">{c.deliverable}</p>

              <InternshipForm
                action="contribution_review"
                data={{ id: c.id }}
                onSaved={saved}
                label="Record contribution decision"
              >
                <label>
                  Next state
                  <select name="decision">
                    {[
                      "shortlisted",

                      "accepted",

                      "rejected",

                      "assigned",

                      "approved",

                      "revision_required",

                      "paid",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>

                <InternshipField
                  name="feedback"
                  label="Feedback and agreed terms"
                  type="textarea"
                  required
                />

                <InternshipField
                  name="payment_reference"
                  label="Actual payment reference (required only to mark paid)"
                />
              </InternshipForm>
            </article>
          ))}
        </>
      )}

      {tab === "Domains & cohorts" && (
        <>
          <details className="card">
            <summary>Add an internship domain</summary>

            <InternshipForm action="config_domain" onSaved={saved}>
              <InternshipField name="slug" label="Stable URL slug" required />

              <InternshipField name="title" label="Title" required />

              <InternshipField name="category" label="Category" required />

              <InternshipField
                name="summary"
                label="Summary"
                type="textarea"
                required
              />

              <label className="internship-checkbox">
                <input name="published" type="checkbox" />
                Publish and enable enrollment
              </label>

              <p>New enrollments use ₹1,000 INR.</p>
            </InternshipForm>
          </details>

          {state.domains.map((d) => (
            <details className="card" key={d.id}>
              <summary>{d.title}</summary>

              <InternshipForm
                action="config_domain"
                data={{ slug: d.slug }}
                onSaved={saved}
              >
                <InternshipField
                  name="title"
                  label="Title"
                  value={d.title}
                  required
                />

                <InternshipField
                  name="summary"
                  label="Summary"
                  value={d.summary}
                  type="textarea"
                  required
                />

                <label className="internship-checkbox">
                  <input
                    name="published"
                    type="checkbox"
                    defaultChecked={d.published}
                  />
                  Published and enrollment enabled
                </label>
              </InternshipForm>
            </details>
          ))}

          {[null, ...state.batches].map((b) => (
            <details className="card" key={b?.id ?? "new"}>
              <summary>
                {b?.code ?? "Add cohort"}{" "}
                {b && !b.ends_at ? "— completion date needs confirmation" : ""}
              </summary>

              <InternshipForm
                action="config_cohort"
                data={b ? { id: b.id } : {}}
                onSaved={saved}
              >
                <InternshipField
                  name="code"
                  label="Cohort code"
                  value={b?.code}
                  required
                />

                <InternshipField
                  name="starts_ist"
                  label="Start (IST)"
                  type="datetime-local"
                  value={ist(b?.starts_at)}
                  required
                />

                <InternshipField
                  name="ends_ist"
                  label="Completion (IST, at least 28 days after start)"
                  type="datetime-local"
                  value={ist(b?.ends_at)}
                  required
                />

                <InternshipField
                  name="opens_ist"
                  label="Registration opens (IST)"
                  type="datetime-local"
                  value={ist(b?.opens_at)}
                  required
                />

                <InternshipField
                  name="closes_ist"
                  label="Registration closes (IST)"
                  type="datetime-local"
                  value={ist(b?.closes_at)}
                  required
                />

                <InternshipField
                  name="issue_after_ist"
                  label="Additional certificate gate (IST)"
                  type="datetime-local"
                  value={ist(b?.internship_issue_after)}
                />

                <InternshipField
                  name="capacity"
                  label="Total capacity"
                  type="number"
                  value={String(b?.capacity ?? 120)}
                  required
                />

                <label className="internship-checkbox">
                  <input name="clearance" type="checkbox" />
                  Require administrative completion clearance
                </label>

                <label className="internship-checkbox">
                  <input
                    name="published"
                    type="checkbox"
                    defaultChecked={b?.published}
                  />
                  Publish / open according to these registration dates
                </label>
              </InternshipForm>
            </details>
          ))}
        </>
      )}

      {tab === "Audit trail" && (
        <section className="card">
          <h2>Recent internship audit events</h2>
          {state.audit.map((e) => (
            <p key={e.id}>
              {internshipDate(e.created_at)} · {e.action} · Actor: {e.actor_id}{" "}
              · Record: {e.entity_id}
            </p>
          ))}
        </section>
      )}

      {tab === "Document templates" && (
        <>
          <p>
            Approving a template authorizes its exact wording and named
            signatory. No signature image is invented. Recommendation wording
            must describe only verified work and completion.
          </p>

          <InternshipForm
            action="config_template"
            label="Approve new template version"
            onSaved={saved}
          >
            <label>
              Document type
              <select name="kind">
                <option value="internship_completion">
                  Internship Completion Certificate
                </option>

                <option value="internship_appreciation">
                  Letter of Appreciation
                </option>

                <option value="internship_recommendation">
                  Letter of Recommendation
                </option>
              </select>
            </label>

            <InternshipField
              name="version"
              label="New version identifier"
              required
            />

            <InternshipField
              name="signatory"
              label="Authorized signatory name and role"
              required
            />

            <InternshipField
              name="body"
              label="Approved wording (use {name}, {domain}, {start}, {end})"
              type="textarea"
              required
            />
          </InternshipForm>

          {state.templates.map((t) => (
            <article className="card" key={t.kind + t.version}>
              <h2>{t.kind.replaceAll("_", " ")}</h2>

              <p>
                {t.version} · {t.active ? "Active" : "Historical"} · Approved{" "}
                {internshipDate(t.approved_at)}
              </p>

              <p>{t.body}</p>

              <p>{t.signatory}</p>
            </article>
          ))}
        </>
      )}

      <div className="internship-actions">
        <button
          className="button button-outline"
          disabled={offset === 0}
          onClick={() => void refresh(Math.max(0, offset - 25))}
        >
          Previous page
        </button>

        <span>
          Page {Math.floor(offset / 25) + 1} · up to 25 records per queue
        </span>

        <button
          className="button button-outline"
          disabled={
            Math.max(
              state.queue.length,

              state.students.length,

              state.credentials.length,

              state.meetings.length,

              state.contributions.length,
            ) < 25
          }
          onClick={() => void refresh(offset + 25)}
        >
          Next page
        </button>
      </div>
    </div>
  );
}

