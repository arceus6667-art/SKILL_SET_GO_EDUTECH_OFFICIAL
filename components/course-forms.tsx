"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  confirmCourseName,
  courseStaffAction,
  type CourseActionState,
} from "@/app/courses/actions";
import { Button } from "@/components/ui/button";
import { coursePortal, type CourseConfig } from "@/lib/course-model";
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
  const router = useRouter();
  useEffect(() => {
    if (state.ok && !name) router.replace(coursePortal);
  }, [state.ok, name, router]);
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

export { EvidenceUpload } from "@/components/course-upload";

export function CourseConfigForm({ config }: { config: CourseConfig }) {
  const [state, action, pending] = useActionState(
    courseStaffAction.bind(null, "configure"),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      <p>
        Program allocation: 28 hours. The replacement course has 6 hours of
        video learning; an additional 5 h 32 min of learning is awaiting the
        program owner’s content details before publication.
      </p>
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
          <label htmlFor={`provider-${i}`}>Provider</label>
          <select
            id={`provider-${i}`}
            name={`provider_${i + 1}`}
            defaultValue={item.provider}
            required
          >
            <option>Infosys Springboard</option>
            <option>Simplilearn SkillUp</option>
          </select>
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
          <label htmlFor={`url-${i}`}>Course destination URL</label>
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
