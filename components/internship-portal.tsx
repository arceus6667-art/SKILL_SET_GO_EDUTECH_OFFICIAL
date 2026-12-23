"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ThemeSwitch } from "@/components/site-nav";
import { signOut } from "@/app/login/actions";
import {
  internshipTabs,
  internshipDate,
  internshipDeclaration,
  internshipTaskMissing,
  internshipFileMime,
  type InternshipState,
  type InternshipWeek,
  type TaskEvidence,
} from "@/lib/internship-model";
import { InternshipResources } from "@/components/internship-resources";
import { InternshipRules } from "@/components/internship-rules";
export async function internshipPost(
  action: string,
  data: Record<string, unknown>,
) {
  const r = await fetch("/api/internship", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error ?? "Could not save. Retry.");
  return result;
}
export function InternshipForm({
  action,
  data = {},
  children,
  label = "Save",
  onSaved,
}: {
  action: string;
  data?: Record<string, unknown>;
  children: ReactNode;
  label?: string;
  onSaved?: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    try {
      const fields: Record<string, unknown> = { ...data };
      for (const [key, val] of new FormData(form)) {
        if (key.endsWith("_json"))
          fields[key.slice(0, -5)] = JSON.parse(String(val));
        else if (key.endsWith("_ist"))
          fields[key.slice(0, -4)] = val
            ? new Date(String(val) + "+05:30").toISOString()
            : null;
        else fields[key] = val;
      }
      form
        .querySelectorAll<HTMLInputElement>('input[type="checkbox"][name]')
        .forEach((c) => {
          fields[c.name] = c.checked;
        });
      if (
        action === "create_student_account" &&
        fields.password !== fields.confirm
      )
        throw Error("Enter the same temporary password twice.");
      const result = await internshipPost(action, fields);
      if (action === "create_student_account")
        form
          .querySelectorAll<HTMLInputElement>('input[type="password"]')
          .forEach((input) => {
            input.value = "";
          });
      setMessage(
        result.student_id
          ? "Allotted User ID: " +
              result.student_id +
              ". " +
              (result.activation === "temporary_password"
                ? "Student must choose and confirm a new password at first sign-in."
                : result.activation === "invitation_requested"
                  ? "Activation email requested; delivery is not yet confirmed."
                  : "The learner can use their existing account password or request recovery.")
          : "Saved successfully.",
      );
      onSaved?.();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save. Retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="internship-form"
      onSubmit={submit}
      onReset={(e) => e.preventDefault()}
    >
      {children}
      <div className="internship-actions">
        <Button disabled={busy}>{busy ? "Saving…" : label}</Button>
        <p role="status" aria-live="polite">
          {message}
        </p>
      </div>
    </form>
  );
}
export function InternshipField({
  name,
  label,
  type = "text",
  required = false,
  value,
  maxLength = 3000,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  value?: string;
  maxLength?: number;
}) {
  return (
    <label>
      {label}
      {type === "textarea" ? (
        <textarea
          name={name}
          defaultValue={value}
          required={required}
          maxLength={maxLength}
          rows={3}
        />
      ) : (
        <input
          name={name}
          type={type}
          defaultValue={value}
          required={required}
          maxLength={maxLength}
        />
      )}
    </label>
  );
}
function Status({ value }: { value: string }) {
  return (
    <span className={"internship-status status-" + value}>
      {value.replaceAll("_", " ")}
    </span>
  );
}
export function InternshipUpload({
  enrollment,
  onUploaded,
  mode,
}: {
  enrollment: string;
  onUploaded: (id: string) => void;
  mode?: "resource";
}) {
  const [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [message, setMessage] = useState("");
  async function upload(file: File) {
    const mime = internshipFileMime(file.name, file.size);
    if (
      !mime ||
      (mode === "resource" &&
        (mime !== "application/pdf" || file.size > 10485760))
    ) {
      setMessage(
        mode === "resource"
          ? "Choose a PDF up to 10 MB."
          : "Unsupported format or file exceeds 50 MB.",
      );
      return;
    }
    setBusy(true);
    setProgress(0);
    setMessage("");
    try {
      const bytes = await file.arrayBuffer(),
        digest = await crypto.subtle.digest("SHA-256", bytes),
        sha256 = Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("");
      const post = async (body: object) => {
        const r = await fetch("/api/internship/uploads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const x = await r.json();
        if (!r.ok) throw Error(x.error);
        return x;
      };
      const ticket = await post({
        action: "prepare",
        enrollment,
        name: file.name,
        size: file.size,
        sha256,
        mode,
      });
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", ticket.url);
        xhr.setRequestHeader("Content-Type", ticket.mime);
        xhr.setRequestHeader("x-upsert", "false");
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable)
            setProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(Error("Upload failed. Retry."));
        xhr.onerror = () => reject(Error("Connection lost. Retry."));
        xhr.send(file);
      });
      await post({ action: "finish", id: ticket.id, mode });
      onUploaded(ticket.id);
      setMessage(
        file.name +
          (mode === "resource"
            ? " uploaded. Publish its document version below."
            : " uploaded. Attach it to your submission; it is not approved yet."),
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Upload failed. Retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="internship-upload">
      <label>
        {mode === "resource"
          ? "Upload handbook PDF (up to 10 MB)"
          : "Upload evidence (up to 50 MB)"}
        <input
          type="file"
          disabled={busy}
          accept=".pdf,.png,.jpg,.jpeg,.webp,.zip,.txt,.md,.py,.js,.ts,.tsx,.jsx,.html,.css,.java,.c,.cpp,.h,.sql,.json,.ipynb,.csv,.r,.yaml,.yml,.xml,.ino,.scad,.pbix,.step,.stp,.stl,.dwg,.dxf,.f3d,.f3z,.fig,.xlsx,.docx,.pptx,.apk,.blend,.slx,.mat,.kicad_pcb,.sch"
          onChange={(e) => {
            if (e.target.files?.[0]) void upload(e.target.files[0]);
          }}
        />
      </label>
      {busy && (
        <progress
          aria-label="Evidence upload progress"
          value={progress}
          max={100}
        />
      )}
      <p role="status">{busy ? progress + "% uploaded" : message}</p>
    </div>
  );
}
function WeeklyWork({
  week,
  state,
  onSaved,
  onMeet,
}: {
  onMeet: (task: string, week: number) => void;
  week: InternshipWeek;
  state: InternshipState;
  onSaved: () => void;
}) {
  const latest = week.submissions[0],
    [evidence, setEvidence] = useState<TaskEvidence>(
      latest?.task_evidence ?? {},
    ),
    [accepted, setAccepted] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const locked =
    latest &&
    !["draft", "revision_required", "rejected", "withdrawn"].includes(
      latest.status,
    );
  function change(id: string, key: string, value: string | boolean | string[]) {
    setEvidence((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));
  }
  async function save(final: boolean) {
    setBusy(true);
    setMessage("");
    try {
      await internshipPost(final ? "submit" : "draft", {
        enrollment: state.enrollment.id,
        id: week.id,
        evidence,
        originality: accepted,
      });
      setMessage(final ? "Submitted for review." : "Draft saved.");
      onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Retry saving.");
    } finally {
      setBusy(false);
    }
  }
  const checklist = week.task_requirements
    .filter((t) => t.required !== false)
    .map((task) => ({
      task,
      missing: internshipTaskMissing(task, evidence[task.id], state.files),
    }));
  const ready = checklist.every((item) => item.missing.length === 0);
  return (
    <article className="card internship-week">
      <div className="internship-card-title">
        <h2>
          {week.title.startsWith("Week ")
            ? week.title
            : `Week ${week.week}: ${week.title}`}
        </h2>
        <Status value={latest?.status ?? "not_started"} />
      </div>
      <p>
        Deadline: {internshipDate(week.due_at)} ·{" "}
        {week.deadline_policy === "strict"
          ? "Deadline enforced"
          : "Late submissions accepted and shown to staff"}
      </p>
      {latest?.reviews?.map((r, i) => (
        <p className="internship-feedback" key={i}>
          <strong>Reviewer feedback:</strong> {r.feedback}
        </p>
      ))}
      {week.task_requirements.map((task) => (
        <div key={task.id}>
          <Button
            type="button"
            variant="outline"
            onClick={() => onMeet(task.id + " — " + task.title, week.week)}
          >
            Schedule a Meet for {task.title}
          </Button>
          <fieldset disabled={Boolean(locked) || busy}>
            <legend>
              {task.title}
              {task.required !== false ? " · Required" : ""}
            </legend>
            <p>
              Task {task.id} · Week {week.week}
            </p>
            <details open>
              <summary>View instructions</summary>
              <p className="internship-preline">{task.instructions}</p>
            </details>
            {task.source_page && (
              <p>
                Official handbook · page {task.source_page}{" "}
                {state.resources
                  .filter((r) => r.document_key === task.source_document_key)
                  .map((r) => (
                    <a
                      key={r.id}
                      href={
                        "/student/resource/" +
                        r.id +
                        "?enrollment=" +
                        state.enrollment.id +
                        "&mode=read#page=" +
                        task.source_page
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open relevant PDF page
                    </a>
                  ))}
              </p>
            )}
            {[
              "explanation",
              "methodology",
              "results",
              "testing",
              "github",
              "demo",
              "linkedin",
              "drive",
              "video",
            ].map((key) => (
              <label key={key}>
                {key === "demo"
                  ? "Demo, Figma or project URL"
                  : key.replaceAll("_", " ")}
                {task.required_fields.includes(key) ? " *" : ""}
                {["explanation", "methodology", "results", "testing"].includes(
                  key,
                ) ? (
                  <textarea
                    rows={3}
                    maxLength={5000}
                    value={String(evidence[task.id]?.[key] ?? "")}
                    onChange={(e) => change(task.id, key, e.target.value)}
                  />
                ) : (
                  <input
                    type="url"
                    value={String(evidence[task.id]?.[key] ?? "")}
                    onChange={(e) => change(task.id, key, e.target.value)}
                    placeholder="https://"
                  />
                )}
              </label>
            ))}
            <p>
              Attached evidence
              {task.required_fields.includes("files") ? " *" : ""}
            </p>
            {state.files.map((file) => (
              <label className="internship-checkbox" key={file.id}>
                <input
                  type="checkbox"
                  checked={(evidence[task.id]?.files ?? []).includes(file.id)}
                  onChange={(e) => {
                    const ids = evidence[task.id]?.files ?? [];
                    change(
                      task.id,
                      "files",
                      e.target.checked
                        ? [...ids, file.id]
                        : ids.filter((x) => x !== file.id),
                    );
                  }}
                />
                {file.name}
              </label>
            ))}
            <InternshipUpload
              enrollment={state.enrollment.id}
              onUploaded={(id) => {
                change(task.id, "files", [
                  ...(evidence[task.id]?.files ?? []),
                  id,
                ]);
                onSaved();
              }}
            />
            <label className="internship-checkbox">
              <input
                type="checkbox"
                checked={Boolean(evidence[task.id]?.ready)}
                onChange={(e) => change(task.id, "ready", e.target.checked)}
              />
              I have prepared this task’s evidence. Staff approval is separate.
            </label>
          </fieldset>
        </div>
      ))}
      <section aria-label="Submission checklist">
        <h3>Before you submit</h3>
        <ul>
          {checklist.map(({ task, missing }) => (
            <li key={task.id}>
              <strong>{task.title}:</strong>{" "}
              {missing.length
                ? missing.join("; ")
                : "Evidence prepared — awaiting staff review"}
            </li>
          ))}
        </ul>
        <p>
          {accepted
            ? "Originality declaration accepted"
            : "Accept the originality declaration before submitting."}
        </p>
      </section>
      <details>
        <summary>Preview complete submission</summary>
        {week.task_requirements.map((task) => (
          <section key={task.id}>
            <h3>{task.title}</h3>
            {Object.entries(evidence[task.id] ?? {})
              .filter(([key]) => key !== "files")
              .map(([key, value]) => (
                <p key={key}>
                  <strong>{key}:</strong> {String(value)}
                </p>
              ))}
            <ul>
              {(evidence[task.id]?.files ?? []).map((id) => (
                <li key={id}>
                  {state.files.find((f) => f.id === id)?.name ??
                    "File unavailable"}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </details>
      {latest?.submitted_at && (
        <p role="status">
          Receipt {latest.id} · Version {latest.attempt} ·{" "}
          {internshipDate(latest.submitted_at)} ·{" "}
          {latest.status.replaceAll("_", " ")}. Submission does not mean
          approval.
        </p>
      )}
      {!locked && (
        <>
          <label className="internship-checkbox">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            {internshipDeclaration}
          </label>
          <div className="internship-actions">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void save(false)}
            >
              Save draft
            </Button>
            <Button
              disabled={busy || !accepted || !ready}
              onClick={() => void save(true)}
            >
              Submit week {week.week}
            </Button>
          </div>
        </>
      )}
      <p role="status">{message}</p>
      <details>
        <summary>
          Submission history ({week.submissions.length} versions)
        </summary>
        {week.submissions.map((s) => (
          <div key={s.id}>
            <p>
              Version {s.attempt} · <Status value={s.status} /> ·{" "}
              {internshipDate(s.submitted_at)}
            </p>
            {s.reviews.map((r, i) => (
              <p key={i}>{r.feedback}</p>
            ))}
            <pre>{JSON.stringify(s.task_evidence, null, 2)}</pre>
          </div>
        ))}
      </details>
    </article>
  );
}
function CredentialCard({
  option,
  state,
  onSaved,
}: {
  option: InternshipState["options"][number];
  state: InternshipState;
  onSaved: () => void;
}) {
  const latest = state.credentials
      .filter((c) => c.option_id === option.id)
      .sort((a, b) => b.version - a.version)[0],
    [file, setFile] = useState("");
  return (
    <article className="card">
      <h2>{option.title}</h2>
      <p>{option.issuer} · External provider</p>
      <p>
        {option.description.replace(
          /https:\/\/skillsetgoedu\.in\/\s*SKILL SET GO EDUTECH\s*[\u2022]?\s*Learn\. Build\. Prove\. Page \d+/g,
          " ",
        )}
      </p>
      <a href={option.url} target="_blank" rel="noopener noreferrer">
        Open official learning resource ↗
      </a>
      <p>
        <Status value={latest?.status ?? "not_started"} />
      </p>
      {latest?.feedback && (
        <p className="internship-feedback">{latest.feedback}</p>
      )}
      {(!latest ||
        ["revision_required", "rejected"].includes(latest.status)) && (
        <>
          <InternshipUpload
            enrollment={state.enrollment.id}
            onUploaded={(id) => {
              setFile(id);
              onSaved();
            }}
          />
          <InternshipForm
            action="credential"
            data={{
              enrollment: state.enrollment.id,
              id: option.id,
              file_id: file,
            }}
            onSaved={onSaved}
            label="Submit credential for verification"
          >
            <InternshipField
              name="learner_name"
              label="Name shown on credential"
              value={state.profile.name}
              required
            />
            <InternshipField
              name="completed_on"
              label="Completion date"
              type="date"
              required
            />
            <InternshipField
              name="credential_id"
              label="Credential ID (optional)"
            />
            <InternshipField
              name="verification_url"
              label="Issuer verification URL (optional)"
              type="url"
            />
            <InternshipField
              name="notes"
              label="Notes (optional)"
              type="textarea"
            />
            {!file && (
              <p>Upload the certificate PDF or screenshot before submitting.</p>
            )}
          </InternshipForm>
        </>
      )}
      <details>
        <summary>Version history</summary>
        {state.credentials
          .filter((c) => c.option_id === option.id)
          .map((c) => (
            <p key={c.id}>
              Version {c.version} · {c.status.replaceAll("_", " ")} ·{" "}
              {c.feedback}{" "}
              <a href={"/student/file/" + c.file_id}>Download evidence</a>
            </p>
          ))}
      </details>
    </article>
  );
}
export function InternshipPortal({ initial }: { initial: InternshipState }) {
  const router = useRouter();
  const refreshing = useRef(false);
  const [now] = useState(() => Date.now());
  const [state, setState] = useState(initial),
    [tab, setTab] = useState<(typeof internshipTabs)[number]>("Overview"),
    [error, setError] = useState(""),
    [issuing, setIssuing] = useState(false),
    [meetingTask, setMeetingTask] = useState({ task: "", week: 1 });
  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const r = await fetch(
        "/api/internship?enrollment=" + initial.enrollment.id,
        { cache: "no-store" },
      );
      const data = await r.json();
      if (!r.ok || data.status !== "ok")
        throw Error("Could not refresh. Retry.");
      setState(data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not refresh.");
    } finally {
      refreshing.current = false;
    }
  }, [initial.enrollment.id]);
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 20000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [refresh]);
  const saved = () => void refresh(),
    eid = state.enrollment.id;
  const totalTasks = state.weeks.reduce(
      (n, w) => n + w.task_requirements.length,
      0,
    ),
    readyTasks = state.weeks.reduce(
      (n, w) =>
        n +
        Object.values(w.submissions[0]?.task_evidence ?? {}).filter(
          (t) => t.ready,
        ).length,
      0,
    ),
    currentWeek = Math.max(
      0,
      Math.min(
        4,
        Math.floor(
          ((state.server_time ? new Date(state.server_time).getTime() : now) -
            new Date(state.batch.starts_at).getTime()) /
            604800000,
        ) + 1,
      ),
    );
  async function complete() {
    setIssuing(true);
    setError("");
    try {
      const r = await fetch("/api/internship/completion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enrollment: eid }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      await refresh();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Document generation could not finish. Retry.",
      );
    } finally {
      setIssuing(false);
    }
  }
  return (
    <div className="internship-shell">
      <aside className="internship-sidebar">
        <p className="eyebrow">SKILL SET GO / INTERN</p>
        <nav aria-label="Internship workspace">
          {internshipTabs.map((item) => (
            <button
              key={item}
              aria-current={tab === item ? "page" : undefined}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
        </nav>
      </aside>
      <div className="internship-main">
        <header className="internship-header">
          <div>
            <strong>{state.profile.name}</strong>
            <small>
              {state.domain.title} · {state.profile.student_id}
            </small>
          </div>
          <div className="internship-actions">
            <ThemeSwitch />
            <form action={signOut}>
              <Button variant="outline">Sign out</Button>
            </form>
          </div>
        </header>
        <div className="internship-mobile">
          <label>
            Internship section
            <select
              value={tab}
              onChange={(e) => setTab(e.target.value as typeof tab)}
            >
              {internshipTabs.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <section className="internship-content">
          <div className="internship-card-title">
            <div>
              <p className="eyebrow">{state.batch.code}</p>
              <h1>{tab}</h1>
            </div>
            <Button variant="outline" onClick={saved}>
              Refresh
            </Button>
          </div>
          {error && <p role="alert">{error}</p>}
          {(tab === "Overview" || tab === "My Internship") && (
            <>
              <section className="card">
                <h2>{state.domain.title}</h2>
                <p>Internship ID: {state.profile.student_id}</p>
                <p>
                  Start: {internshipDate(state.batch.starts_at)}
                  <br />
                  Completion: {internshipDate(state.batch.ends_at)}
                </p>
                {state.enrollments.length > 1 && (
                  <label>
                    Your enrollments
                    <select
                      value={eid}
                      onChange={(e) => {
                        router.push("/student?enrollment=" + e.target.value);
                      }}
                    >
                      {state.enrollments.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title} · {n.batch}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p>
                  Current internship week:{" "}
                  {currentWeek === 0 ? "Not started" : currentWeek} | Tasks
                  marked ready: {readyTasks}/{totalTasks} | Tasks to prepare:{" "}
                  {Math.max(0, totalTasks - readyTasks)}
                </p>
                <p>
                  <strong>
                    {state.eligibility.progress}% verified progress
                  </strong>{" "}
                  · {state.eligibility.weeks_approved} of 4 weeks approved ·{" "}
                  {state.eligibility.credentials_verified} of 3 credentials
                  verified
                </p>
                <progress
                  aria-label="Verified internship completion"
                  value={state.eligibility.progress}
                  max={100}
                />
                <p>
                  Next action:{" "}
                  {state.eligibility.weeks_approved < 4
                    ? "Prepare your next weekly submission."
                    : state.eligibility.credentials_verified < 3
                      ? "Submit external credentials for verification."
                      : state.eligibility.eligible
                        ? "Apply for your final documents."
                        : "Review your document eligibility date below."}
                </p>
                <Button
                  onClick={() =>
                    setTab(
                      state.eligibility.eligible
                        ? "Certificates & Documents"
                        : "Weekly Tasks",
                    )
                  }
                >
                  {state.eligibility.eligible
                    ? "Apply for final documents"
                    : "Open weekly tasks"}
                </Button>
              </section>
              <section className="internship-grid">
                {state.weeks.map((w) => (
                  <article className="card" key={w.id}>
                    <h3>Week {w.week}</h3>
                    <p>{w.title}</p>
                    <Status value={w.submissions[0]?.status ?? "not_started"} />
                    <p>{internshipDate(w.due_at)}</p>
                  </article>
                ))}
              </section>
              <InternshipResources
                resources={state.resources}
                enrollment={eid}
              />
              <InternshipRules />
            </>
          )}
          <section
            hidden={
              !["Weekly Tasks", "Submit Work", "My Submissions"].includes(tab)
            }
          >
            <InternshipResources resources={state.resources} enrollment={eid} />
            {state.weeks.length ? (
              state.weeks
                .sort((a, b) => a.week - b.week)
                .map((w) => (
                  <WeeklyWork
                    key={w.id}
                    week={w}
                    onMeet={(task, week) => {
                      setMeetingTask({ task, week });
                      setTab("Schedule a Meet");
                    }}
                    state={state}
                    onSaved={saved}
                  />
                ))
            ) : (
              <div className="card">
                <h2>Your weekly tasks are not published yet</h2>
                <p>
                  Staff will publish the four weeks for your assigned domain and
                  cohort. Your enrollment is preserved.
                </p>
              </div>
            )}
          </section>
          <section hidden={tab !== "External Certifications"}>
            <p>
              Choose at least three distinct approved options. Uploading
              evidence does not grant credit; staff must verify it.
            </p>
            <div className="internship-grid">
              {state.options.map((option) => (
                <CredentialCard
                  key={option.id}
                  option={option}
                  state={state}
                  onSaved={saved}
                />
              ))}
            </div>
            {!state.options.length && (
              <p className="card">
                Staff must confirm and publish the official credential options
                for this domain.
              </p>
            )}
          </section>
          {tab === "Learning Resources" && (
            <InternshipResources resources={state.resources} enrollment={eid} />
          )}
          <section hidden={tab !== "Schedule a Meet"}>
            <p>
              All times are in Asia/Kolkata. Request at least 24 hours ahead;
              the meeting is confirmed only when staff provides the details.
            </p>
            <InternshipForm
              key={meetingTask.task + meetingTask.week}
              action="meeting"
              data={{ enrollment: eid, key: crypto.randomUUID() }}
              label="Request mentorship"
              onSaved={saved}
            >
              <div className="internship-grid">
                <label>
                  Week
                  <select name="week" defaultValue={meetingTask.week}>
                    {[1, 2, 3, 4].map((w) => (
                      <option key={w}>{w}</option>
                    ))}
                  </select>
                </label>
                <InternshipField
                  name="task"
                  label="Task or topic"
                  value={meetingTask.task}
                  required
                />
                <InternshipField name="subject" label="Subject" required />
                <InternshipField
                  name="preferred_at_ist"
                  label="Preferred date and time (IST)"
                  type="datetime-local"
                  required
                />
                <InternshipField
                  name="problem"
                  label="What help do you need?"
                  type="textarea"
                  required
                />
                <InternshipField
                  name="tried"
                  label="What have you tried?"
                  type="textarea"
                  required
                />
                <label>
                  Did you encounter an issue?
                  <select name="encountered_issue" required>
                    <option value="false">No</option>
                    <option value="true">Yes — describe it below</option>
                  </select>
                </label>
                <InternshipField
                  name="issue"
                  label="Issue description (required when Yes)"
                  type="textarea"
                />
                <InternshipField
                  name="expected"
                  label="Expected result"
                  required
                />
                <InternshipField name="actual" label="Actual result" required />
                <InternshipField
                  name="evidence"
                  label="Evidence link (optional)"
                  type="url"
                />
                <InternshipField
                  name="notes"
                  label="Additional notes"
                  type="textarea"
                />
              </div>
            </InternshipForm>
            {state.meetings.map((m) => (
              <article className="card" key={m.id}>
                <h3>{m.subject}</h3>
                <Status value={m.status} />
                <p>Requested: {internshipDate(m.preferred_at)}</p>
                {m.confirmed_at && (
                  <p>
                    Confirmed: {internshipDate(m.confirmed_at)} · {m.mentor}
                  </p>
                )}
                {m.meet_url && m.status === "confirmed" && (
                  <a
                    href={m.meet_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Join Google Meet ↗
                  </a>
                )}
                <p>{m.feedback}</p>
              </article>
            ))}
          </section>
          <section hidden={tab !== "Contribution Opportunities"}>
            <p>
              Optional paid work. Selection and compensation follow each
              opportunity’s terms and have no effect on your internship
              completion.
            </p>
            {state.opportunities.length ? (
              state.opportunities.map((o) => {
                const application = state.contributions.find(
                  (c) => c.opportunity_id === o.id,
                );
                return (
                  <article className="card" key={o.id}>
                    <h2>{o.title}</h2>
                    <p>{o.description}</p>
                    <p>
                      <strong>Compensation:</strong> {o.compensation}
                    </p>
                    <p>
                      Skills: {o.skills}
                      <br />
                      Deliverables: {o.deliverables}
                      <br />
                      Eligibility: {o.eligibility}
                      <br />
                      Positions: {o.positions}
                    </p>
                    <p>
                      Apply by {internshipDate(o.apply_by)}
                      <br />
                      Work due {internshipDate(o.work_by)}
                    </p>
                    {application ? (
                      <>
                        <Status value={application.status} />
                        <p>{application.feedback}</p>
                        {["assigned", "revision_required"].includes(
                          application.status,
                        ) && (
                          <InternshipForm
                            action="contribution_submit"
                            data={{ enrollment: eid, id: application.id }}
                            label="Submit contribution"
                            onSaved={saved}
                          >
                            <InternshipField
                              name="deliverable"
                              label="Work, explanation and protected evidence link"
                              type="textarea"
                              required
                            />
                          </InternshipForm>
                        )}
                        {application.paid_at && (
                          <p>
                            Payment recorded{" "}
                            {internshipDate(application.paid_at)} ·{" "}
                            {application.payment_reference}
                          </p>
                        )}
                      </>
                    ) : new Date(o.apply_by).getTime() > now ? (
                      <InternshipForm
                        action="apply"
                        data={{ enrollment: eid, id: o.id }}
                        label="Apply voluntarily"
                        onSaved={saved}
                      >
                        <InternshipField
                          name="reason"
                          label="Why would you like to apply?"
                          type="textarea"
                          required
                        />
                        <InternshipField
                          name="skills"
                          label="Relevant skills"
                          required
                        />
                        <InternshipField
                          name="portfolio"
                          label="Portfolio or GitHub URL (optional)"
                          type="url"
                        />
                        <InternshipField
                          name="experience"
                          label="Previous experience (optional)"
                          type="textarea"
                        />
                        <InternshipField
                          name="availability"
                          label="Availability"
                          required
                        />
                        <InternshipField
                          name="notes"
                          label="Additional notes"
                          type="textarea"
                        />
                      </InternshipForm>
                    ) : (
                      <p>Applications closed.</p>
                    )}
                  </article>
                );
              })
            ) : (
              <p className="card">No opportunities are currently published.</p>
            )}
          </section>
          {tab === "Certificates & Documents" && (
            <>
              <section className="card">
                <h2>Final document eligibility</h2>
                {state.eligibility.reasons.length ? (
                  <ul>
                    {state.eligibility.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                ) : (
                  <p>You have met the verified internship requirements.</p>
                )}
                <Button
                  disabled={!state.eligibility.eligible || issuing}
                  onClick={() => void complete()}
                >
                  {issuing
                    ? "Preparing documents…"
                    : "Apply / retry final documents"}
                </Button>
              </section>
              {state.documents.map((d) => (
                <article className="card" key={d.id}>
                  <h3>{d.title || d.document_type}</h3>
                  <Status value={d.status} />
                  <p>{d.document_number}</p>
                  {d.status === "valid" && (
                    <a
                      className="button button-outline"
                      href={"/student/document/" + d.id + "?enrollment=" + eid}
                    >
                      Download PDF
                    </a>
                  )}
                </article>
              ))}
            </>
          )}
          {tab === "Notifications" && (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  void internshipPost("read_notifications", { enrollment: eid })
                    .then(saved)
                    .catch((e) => setError(e.message))
                }
              >
                Mark as read
              </Button>
              {state.notifications.length ? (
                state.notifications.map((n) => (
                  <article className="card" key={n.id}>
                    <h3>{n.title}</h3>
                    <p>{n.body}</p>
                    <small>{internshipDate(n.created_at)}</small>
                  </article>
                ))
              ) : (
                <p className="card">No notifications yet.</p>
              )}
            </>
          )}
          {tab === "Profile" && (
            <section className="card">
              <h2>Your allotted account</h2>
              <p>
                {state.profile.student_id} · {state.email}
              </p>
              <InternshipForm
                action="profile_save"
                data={{ enrollment: eid, version: state.profile.version }}
                onSaved={saved}
              >
                <InternshipField
                  name="name"
                  label="Official name"
                  value={state.profile.name}
                  required
                />
                <InternshipField
                  name="phone"
                  label="Phone"
                  value={state.profile.phone}
                />
                <InternshipField
                  name="city"
                  label="City"
                  value={state.profile.city}
                />
                <InternshipField
                  name="linkedin"
                  label="LinkedIn URL"
                  type="url"
                  value={state.profile.linkedin}
                />
                <InternshipField
                  name="github"
                  label="GitHub URL"
                  type="url"
                  value={state.profile.github}
                />
              </InternshipForm>
              <p>
                Contact staff for name corrections after final document
                issuance.
              </p>
              <div className="internship-actions">
                <Button
                  variant="outline"
                  onClick={() => router.push("/auth/password")}
                >
                  Change password
                </Button>
                <ThemeSwitch />
              </div>
            </section>
          )}
          <section hidden={tab !== "Help & Support"}>
            <InternshipForm
              action="ticket"
              data={{
                enrollment: eid,
                key: crypto.randomUUID(),
                category: "general",
              }}
              label="Send support request"
              onSaved={saved}
            >
              <InternshipField name="subject" label="Subject" required />
              <InternshipField
                name="message"
                label="How can we help?"
                type="textarea"
                required
                maxLength={2500}
              />
            </InternshipForm>
            <InternshipRules />
          </section>
        </section>
      </div>
    </div>
  );
}
