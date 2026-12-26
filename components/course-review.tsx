"use client";
import { useActionState } from "react";
import {
  courseStaffAction,
  courseApprovalPolicyAction,
  type CourseActionState,
} from "@/app/courses/actions";
import { Button } from "@/components/ui/button";
import { taskChecks, type SubmissionVersion } from "@/lib/course-tasks";
const initial: CourseActionState = { message: "" };
export function EvidenceReview({
  evidenceId,
  version,
  status,
}: {
  evidenceId: string;
  version: SubmissionVersion;
  status: string;
}) {
  const [state, action, pending] = useActionState(
    courseStaffAction.bind(null, "review"),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      <input type="hidden" name="id" value={evidenceId} />
      <input type="hidden" name="submission_id" value={version.id} />
      <fieldset>
        <legend>Review checklist</legend>
        {Object.entries(
          taskChecks(
            version.slot,
            Boolean(version.issuer_url || version.certificate_id),
          ),
        ).map(([key, text]) => (
          <label className="course-check" key={key}>
            <input type="checkbox" name="checklist" value={key} />
            {text}
          </label>
        ))}
      </fieldset>
      <label htmlFor={`decision-${version.id}`}>Decision</label>
      <select
        id={`decision-${version.id}`}
        name="status"
        defaultValue="changes_requested"
      >
        <option value="changes_requested">
          {status === "approved"
            ? "Reopen and request changes"
            : "Request changes"}
        </option>
        {status === "pending_review" && (
          <option value="approved">Approve current version</option>
        )}
      </select>
      <label htmlFor={`feedback-${version.id}`}>
        Feedback visible to the learner (required for changes)
      </label>
      <textarea
        id={`feedback-${version.id}`}
        name="feedback"
        maxLength={4000}
      />
      <label htmlFor={`admin-note-${version.id}`}>
        Administrative note (staff only)
      </label>
      <textarea
        id={`admin-note-${version.id}`}
        name="admin_note"
        maxLength={4000}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving decision…" : "Record review decision"}
      </Button>
      <p role={state.ok ? "status" : "alert"}>{state.message}</p>
    </form>
  );
}
export function ApproveClassroomDataset() {
  const [state, action, pending] = useActionState(
    courseStaffAction.bind(null, "approve_dataset"),
    initial,
  );
  return (
    <form action={action}>
      <Button type="submit" disabled={pending}>
        {pending ? "Publishing…" : "Approve classroom copy for learners"}
      </Button>
      <p role={state.ok ? "status" : "alert"}>{state.message}</p>
    </form>
  );
}

export function CourseApprovalControls({
  mode,
}: {
  mode: "automatic" | "manual";
}) {
  const [setting, save, saving] = useActionState(
    courseApprovalPolicyAction.bind(null, "set_mode"),
    initial,
  );
  const [bulk, approve, approving] = useActionState(
    courseApprovalPolicyAction.bind(null, "approve_all"),
    initial,
  );
  return (
    <section className="course-panel">
      <h2>Submission approvals</h2>
      <p>
        Current mode:{" "}
        <strong>{mode === "automatic" ? "Automatic" : "Manual"}</strong>.
        Automatic mode accepts successfully uploaded certificates and coursework
        under course policy; it does not claim manual verification or change
        exam marks.
      </p>
      <form action={save} className="gateway-form">
        <label>
          Approval mode
          <select name="mode" defaultValue={mode}>
            <option value="automatic">
              Automatic — accept new submissions immediately
            </option>
            <option value="manual">Manual — staff review required</option>
          </select>
        </label>
        <Button disabled={saving}>
          {saving ? "Saving…" : "Save approval mode"}
        </Button>
        <p role={setting.ok ? "status" : "alert"}>{setting.message}</p>
      </form>
      <form action={approve}>
        <Button variant="outline" disabled={approving}>
          {approving ? "Approving…" : "Approve All current course submissions"}
        </Button>
        <p>
          Applies to the latest submitted certificate and assignment versions
          across this course. History and exam grades remain intact.
        </p>
        <p role={bulk.ok ? "status" : "alert"}>{bulk.message}</p>
      </form>
    </section>
  );
}
