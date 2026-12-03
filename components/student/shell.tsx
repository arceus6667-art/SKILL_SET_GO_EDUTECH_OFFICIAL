import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/login/actions";
import { ThemeSwitch } from "@/components/site-nav";
import { EnrollmentPicker, NotificationBell, RefreshWorkspace } from "@/components/student/controls";
import { Button } from "@/components/ui/button";
import { notifications, type StudentContext } from "@/lib/student/data";
import { studentHref, studentTabs, type StudentSection } from "@/lib/student/routes";

export async function StudentShell({ context, section, welcomeNotice, children }: { context: StudentContext; section: StudentSection; welcomeNotice?: ReactNode; children: ReactNode }) {
  const { enrollment, enrollments, name } = context;
  const inbox = await notifications(context).catch(() => null);
  const floating = inbox?.items.find((item) => item.floating && !item.read_at);
  const title = studentTabs.find(([slug]) => slug === section)?.[1] ?? "Today";
  return <div className="student-workspace">
    <header className="student-header">
      <div className="student-header-row">
        <Link href={studentHref("today", enrollment.id)} className="student-brand">
          <Image src="/logo.webp" alt="Skill Set Go Edutech" width={54} height={54} />
          <span>Student Workspace</span>
        </Link>
        <div className="student-account">
          <NotificationBell enrollment={enrollment.id} items={inbox?.items ?? []} unread={inbox?.unread ?? 0} unavailable={!inbox} />
          <ThemeSwitch />
          <span className="student-account-name" title={name}>{name}</span>
          <form action={signOut}><Button type="submit" size="sm" variant="outline">Sign out</Button></form>
        </div>
      </div>
      <nav className="student-tabs" aria-label="Student workspace">
        {studentTabs.map(([slug, label]) => <Link key={slug} href={studentHref(slug, enrollment.id)} aria-current={slug === section ? "page" : undefined}>{label}</Link>)}
      </nav>
    </header>
    <div className="student-frame">
      {floating && <aside className="card student-card" role="status"><strong>{floating.title}</strong><p>{floating.body}</p></aside>}{welcomeNotice}
      <div className="student-heading">
        <div><p className="eyebrow">{enrollment.domain.title}</p><h1>{title}</h1></div>
        <div className="student-heading-actions">
          {enrollments.length > 1 && <EnrollmentPicker section={section} enrollment={enrollment.id} choices={enrollments.map((item) => ({ id: item.id, label: item.domain.title + " · " + item.batch.code }))} />}
          <RefreshWorkspace />
        </div>
      </div>
      {children}
    </div>
  </div>;
}
