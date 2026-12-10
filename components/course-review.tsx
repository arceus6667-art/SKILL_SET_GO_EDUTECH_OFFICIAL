"use client";
import { useActionState } from "react";
import {
  courseStaffAction,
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
