"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { markStudentNotifications, rememberStudentEnrollment } from "@/app/student/actions";
import { studentHref, type StudentSection } from "@/lib/student/routes";
import { validateWorkUrl } from "@/lib/student/learning-format";
import { deadlineLabel } from "@/lib/student/calendar";
import Link from "next/link";

export function RefreshWorkspace({ label = "Refresh" }: { label?: string } = {}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => start(() => router.refresh())}>
    <RefreshCw size={15} aria-hidden="true" /> {pending ? "Refreshing…" : label}
  </Button>;
}

export function EnrollmentPicker({ section, enrollment, choices }: { section: StudentSection; enrollment: string; choices: { id: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return <div className="student-enrollment-picker">
    <label htmlFor="student-enrollment">Enrollment</label>
    <select id="student-enrollment" value={enrollment} disabled={pending} onChange={(event) => {
      const chosen = event.target.value;
      setError(false);
      start(async () => {
        try {
          const result = await rememberStudentEnrollment(chosen);
          if (!result.ok) setError(true);
          router.push(studentHref(section, chosen));
        } catch { setError(true); }
      });
    }}>
      {choices.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
    </select>
    {error && <p role="alert">Your enrollment preference could not be saved.</p>}
  </div>;
}

type Notice = { id: string; title: string; body: string | null; kind: string; assignment_id: string | null; read_at: string | null; created_at: string; cta?: string | null; floating?: boolean };

export function NotificationBell({ enrollment, unread, items, unavailable }: { enrollment: string; unread: number; items: Notice[]; unavailable?: boolean }) {
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  function mark(id?: string) {
    setError(false);
    start(async () => {
      try {
        const result = await markStudentNotifications(enrollment, id);
        if (!result.ok) setError(true);
        else router.refresh();
      } catch { setError(true); }
    });
  }
  return <details className="student-notifications" ref={details} onKeyDown={(event) => {
    if (event.key === "Escape" && details.current?.open) { details.current.open = false; summary.current?.focus(); }
  }}>
    <summary ref={summary} className="button button-outline button-icon" aria-label={"Notifications" + (unread ? ", " + unread + " unread" : "")}>
      <Bell size={17} aria-hidden="true" />{unread > 0 && <span className="student-unread" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
    </summary>
    <section aria-label="Recent notifications" className="card student-notification-panel">
      <div className="student-notification-top"><h2>Notifications</h2>{unread > 0 && <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => mark()}>Mark all as read</Button>}</div>
      {error && <p role="alert">Notifications could not be updated. Try again.</p>}
      {unavailable ? <p role="status">Notifications could not be loaded. Refresh to try again.</p> : items.length === 0 ? <p>No notifications yet.</p> : <ul>
        {items.map((item) => {
          const target = item.assignment_id ? studentHref("tasks", enrollment, { assignment: item.assignment_id }) :
            studentHref(item.kind === "document_issued" ? "certification" : item.kind === "support_reply" ? "support" : "today", enrollment);
          return <li key={item.id} data-unread={!item.read_at}>
            <Link href={target} onClick={() => { if (details.current) details.current.open = false; }}>
              <strong>{item.title}</strong>
              {item.body && <span>{item.body}</span>}
            </Link>
            {item.cta && validateWorkUrl(item.cta, "demo") && <a href={item.cta} target="_blank" rel="noreferrer">Open announcement link</a>}<div className="student-notification-meta"><time dateTime={item.created_at}>{deadlineLabel(item.created_at)}</time>{!item.read_at && <Button size="sm" type="button" variant="ghost" disabled={pending} onClick={() => mark(item.id)}>Mark as read</Button>}</div>
          </li>;
        })}
      </ul>}
    </section>
  </details>;
}
