"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { sendSupport, saveStudentProfile } from "@/app/student/service-actions";
import { profileFields, supportCategories, type ProfileFields } from "@/lib/student/service-format";
import type { ProfileRecord } from "@/lib/student/services";

type Feedback = { text: string; error?: boolean };
const supportError: Record<string, string> = {
  invalid: "Check the subject, category and message, then try again.",
  closed: "This conversation is resolved. Start a new request if you still need help.",
  limited: "You have reached the recent support limit. Wait up to 15 minutes and try again.",
};
const fieldLabels: Record<keyof ProfileFields, string> = { name: "Name", phone: "Phone", city: "City", linkedin: "LinkedIn", github: "GitHub" };

function Result({ feedback }: { feedback: Feedback | null }) {
  return feedback && <p className={feedback.error ? "learning-feedback-error" : "learning-feedback"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>;
}

export function SupportForm({ enrollment, ticket }: { enrollment: string; ticket?: string }) {
  const router = useRouter();
  const request = useRef<string | null>(null);
  const [values, setValues] = useState({ subject: "", category: "general", message: "" });
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, start] = useTransition();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const key = request.current ?? crypto.randomUUID();
    request.current = key;
    setFeedback(null);
    start(async () => {
      try {
        const result = await sendSupport(enrollment, { ...values, ticket, key });
        if (result.status !== "ok") {
          if (result.status !== "unavailable") request.current = null;
          setFeedback({ text: supportError[result.status] ?? "Your message could not be saved. Try again.", error: true });
          return;
        }
        const reference = "reference" in result ? result.reference : undefined;
        request.current = null;
        setValues({ subject: "", category: "general", message: "" });
        setFeedback({ text: ticket ? "Reply sent." : "Support request sent." + (reference ? " Ticket " + reference : "") });
        router.refresh();
      } catch { setFeedback({ text: "The request could not be confirmed. Your message is still here. Try again.", error: true }); }
    });
  }
  return <form className="service-form" onSubmit={submit}>
    <fieldset disabled={pending}>
      <div className={ticket ? "service-reply-grid" : "service-form-grid"}>
        {!ticket && <div className="service-form-stack">
          <label>Subject<input value={values.subject} onChange={(e) => setValues({ ...values, subject: e.target.value })} required minLength={4} maxLength={140} /></label>
          <label>Category<select value={values.category} onChange={(e) => setValues({ ...values, category: e.target.value })}>{Object.entries(supportCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        </div>}
        <label>{ticket ? "Your reply" : "Message"}<textarea rows={ticket ? 3 : 5} value={values.message} onChange={(e) => setValues({ ...values, message: e.target.value })} required minLength={2} maxLength={2500} /></label>
      </div>
      <Button className={ticket ? "" : "service-full-button"} type="submit" disabled={pending}>{pending ? "Sending…" : ticket ? "Send Reply" : "Send Request"}</Button>
    </fieldset>
    <Result feedback={feedback} />
  </form>;
}

export function ProfileForm({ enrollment, profile, batch, start }: { enrollment: string; profile: ProfileRecord; batch: string; start: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<{ values: ProfileFields; version: number } | null>(null);
  const [saved, setSaved] = useState<{ values: ProfileFields; version: number } | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pending, begin] = useTransition();
  const latest = {
    name: profile.name, phone: profile.phone ?? "", city: profile.city ?? "", linkedin: profile.linkedin ?? "", github: profile.github ?? "",
  };
  const baseline = saved && saved.version > profile.version ? saved : { values: latest, version: profile.version };
  const values = draft?.values ?? baseline.values;
  const dirty = !!draft && (draft.version !== baseline.version || profileFields.some((key) => values[key] !== baseline.values[key]));

  useEffect(() => {
    if (!dirty) return;
    function blockUnload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    function confirmLink(event: MouseEvent) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const anchor = event.target.closest("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download") || anchor.getAttribute("href")?.startsWith("#")) return;
      const next = new URL(anchor.href);
      if (next.href === window.location.href) return;
      if (!window.confirm("Leave the profile page without saving your changes?")) { event.preventDefault(); event.stopPropagation(); }
    }
    document.addEventListener("click", confirmLink, true);
    window.addEventListener("beforeunload", blockUnload);
    return () => { document.removeEventListener("click", confirmLink, true); window.removeEventListener("beforeunload", blockUnload); };
  }, [dirty]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || pending || !draft) return;
    setFeedback(null);
    begin(async () => {
      try {
        const result = await saveStudentProfile(enrollment, draft.version, draft.values);
        if (result.status === "ok" && "version" in result && typeof result.version === "number") {
          setSaved({ values: Object.fromEntries(profileFields.map((key) => [key, draft.values[key].trim()])) as ProfileFields, version: result.version });
          setDraft(null);
          setFeedback({ text: "Profile saved." });
          router.refresh();
          return;
        }
        setFeedback({ text: result.status === "stale" ? "Your saved profile changed elsewhere. Your edits are still here. Use the saved profile to load the latest version before editing again." : result.status === "invalid" ? "Check the name, phone number, city and personal profile links." : "The profile could not be saved. Your edits are still here.", error: true });
      } catch { setFeedback({ text: "The profile save could not be confirmed. Review your saved profile or retry.", error: true }); }
    });
  }

  return <form className="service-form" onSubmit={submit}>
    <fieldset disabled={pending}>
      <div className="service-form-grid">
        {profileFields.map((key) => <label key={key}>{fieldLabels[key]}<input value={values[key]} type={key === "phone" ? "tel" : key === "linkedin" || key === "github" ? "url" : "text"} required={key === "name"} minLength={key === "name" ? 2 : undefined} maxLength={key === "name" ? 140 : key === "city" ? 100 : key === "phone" ? 25 : 250} onChange={(event) => {
          setDraft({ version: draft?.version ?? baseline.version, values: { ...values, [key]: event.target.value } });
        }} /></label>)}
        <label>Batch<input value={batch} readOnly /><small>Assigned by Academy Staff</small></label>
        <label>Internship start date<input value={start} readOnly /><small>Assigned by Academy Staff</small></label>
      </div>
      <Button className="service-full-button" type="submit" disabled={!dirty || pending}>{pending ? "Saving…" : "Save Profile"}</Button>
      {dirty && <Button size="sm" variant="outline" type="button" onClick={() => {
        if (window.confirm("Discard your unsaved edits and reload the saved profile?")) { setDraft(null); setSaved(null); setFeedback(null); router.refresh(); }
      }}>Use saved profile</Button>}
    </fieldset>
    <Result feedback={feedback} />
  </form>;
}
