"use client";
import { useActionState, useState } from "react";
import {
  confirmCourseName,
  uploadCourseEvidence,
  courseStaffAction,
  type CourseActionState,
} from "@/app/courses/actions";
import { Button } from "@/components/ui/button";
import type { CourseConfig, Evidence } from "@/lib/course-model";
const initial: CourseActionState = { message: "" };

export function CertificateNameForm({
  email,
  name = "",
}: {
  email: string;
  name?: string;
}) {
  const [value, setValue] = useState(name);
  const [state, action, pending] = useActionState(confirmCourseName, initial);
  return (
    <form action={action} className="gateway-form course-form">
      <label htmlFor="course-email">Google email</label>
      <input id="course-email" value={email} readOnly type="email" />
      <label htmlFor="certificate-name">Official certificate name</label>
      <input
        id="certificate-name"
        name="name"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        autoComplete="name"
        required
        minLength={2}
        maxLength={160}
        dir="auto"
      />
      <label htmlFor="confirm-certificate-name">
        Enter your official name again
      </label>
      <input
        id="confirm-certificate-name"
        name="confirm_name"
        autoComplete="off"
        required
        minLength={2}
        maxLength={160}
        dir="auto"
      />
      <div className="course-name-preview">
        <span>Certificate name preview</span>
        <strong>
          <bdi>{value.trim() || "Your official name"}</bdi>
        </strong>
        <small>Power BI Applied Analytics · Skill Set Go Edutech</small>
      </div>
      <label className="course-check">
        <input name="confirmed" type="checkbox" required /> I confirm this is
        the official name to print on my certificate.
      </label>
      <Button type="submit" variant="accent" disabled={pending}>
        {pending
          ? "Saving name…"
          : name
            ? "Save corrected name"
            : "Confirm name & enter course"}
      </Button>
      <p role={state.ok ? "status" : "alert"}>{state.message}</p>
    </form>
  );
}

export function EvidenceUpload({
  slot,
  label,
}: {
  slot: string;
  label: string;
}) {
  const [state, action, pending] = useActionState(
    uploadCourseEvidence.bind(null, slot),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-upload">
      <label htmlFor={`upload-${slot}`}>{label}</label>
      <input
        id={`upload-${slot}`}
        name="file"
        type="file"
        accept="application/pdf,.pdf"
        required
        aria-describedby={`hint-${slot}`}
      />
      <small id={`hint-${slot}`}>
        PDF only · up to 3 MB · private staff review
      </small>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Submitting…" : "Upload for review"}
      </Button>
      <p role={state.ok ? "status" : "alert"}>{state.message}</p>
    </form>
  );
}

export function CourseConfigForm({ config }: { config: CourseConfig }) {
  const [state, action, pending] = useActionState(
    courseStaffAction.bind(null, "configure"),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      {config.external_courses.map((item, i) => (
        <fieldset key={item.slot}>
          <legend>External course {i + 1}</legend>
          <label htmlFor={`title-${i}`}>Title</label>
          <input
            id={`title-${i}`}
            name={`title_${i + 1}`}
            defaultValue={item.title}
            required
            maxLength={180}
          />
          <label htmlFor={`minutes-${i}`}>Estimated minutes</label>
          <input
            id={`minutes-${i}`}
            name={`minutes_${i + 1}`}
            type="number"
            min={1}
            max={10080}
            defaultValue={item.minutes}
            required
          />
          <label htmlFor={`url-${i}`}>Infosys sign-in destination URL</label>
          <input
            id={`url-${i}`}
            name={`url_${i + 1}`}
            type="url"
            defaultValue={item.url}
            required
            maxLength={1500}
          />
        </fieldset>
      ))}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save course configuration"}
      </Button>
      <p role={state.ok ? "status" : "alert"}>{state.message}</p>
    </form>
  );
}

export function EvidenceReview({ evidence }: { evidence: Evidence }) {
  const [state, action, pending] = useActionState(
    courseStaffAction.bind(null, "review"),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      <input type="hidden" name="id" value={evidence.id} />
      <input type="hidden" name="object_path" value={evidence.object_path} />
      <label htmlFor={`status-${evidence.id}`}>Review decision</label>
      <select
        id={`status-${evidence.id}`}
        name="status"
        defaultValue="changes_requested"
      >
        <option value="changes_requested">Changes requested</option>
        <option value="approved">Approved</option>
      </select>
      <label htmlFor={`feedback-${evidence.id}`}>
        Feedback (required for changes)
      </label>
      <textarea
        id={`feedback-${evidence.id}`}
        name="feedback"
        maxLength={2000}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save review"}
      </Button>
      <p role={state.ok ? "status" : "alert"}>{state.message}</p>
    </form>
  );
}
