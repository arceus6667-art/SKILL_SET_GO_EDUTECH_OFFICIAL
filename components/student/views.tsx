import Link from "next/link";
import { ChevronLeft, ChevronRight, ArrowRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { calendarKey, dateKey, dayLabel, deadlineLabel, istMidnight, shiftDay, weekStart } from "@/lib/student/calendar";
import { studentToday, studentTimeline, type Entry, type StudentContext } from "@/lib/student/data";
import { studentHref } from "@/lib/student/routes";
import { StudentShell } from "@/components/student/shell";

const labels = { pending: "Pending", submitted: "Submitted", reviewed: "Reviewed", completed: "Completed" };

function EventName({ entry, enrollment }: { entry: Entry; enrollment: string }) {
  const title = <>{entry.week !== null && <span className="student-event-week">Week {entry.week} · </span>}{entry.title}</>;
  return entry.assignment ? <Link href={studentHref("tasks", enrollment, { assignment: entry.assignment })}>{title}</Link> : <span>{title}</span>;
}

export async function TodayView({ context }: { context: StudentContext }) {
  const { enrollment, name } = context;
  const now = new Date();
  const today = dateKey(now);
  const data = await studentToday(context, now.toISOString());
  const notices = data.notices.length ? <div className="student-notices">{data.notices.map((notice) => <aside className="student-notice" aria-label={notice.title} key={notice.id}><strong>{notice.title}</strong><p>{notice.body}</p></aside>)}</div> : null;
  const applicationLabel = ({ submitted: "Pending", reviewing: "Under review", approved: "Approved", declined: "Rejected", withdrawn: "Withdrawn" } as Record<string, string>)[data.application ?? ""] ?? "No linked application";
  return <StudentShell context={context} section="today" welcomeNotice={notices}>
    <Card className="student-card student-welcome">
      <time className="student-date" dateTime={today}>{dayLabel(today, true)} · IST</time>
      <h2>Welcome back, {name}</h2>
      <p className="student-muted">{enrollment.domain.title} · {enrollment.batch.code}</p>
      <div className="student-summary">
        <section><h3>Application</h3><p>{applicationLabel}</p></section>
        <section><h3>Weekly Work</h3><p>{data.required ? data.submitted + " / " + data.required + " submitted" : "No required weeks published"}</p>
          {data.required > 0 && <p className="student-muted">{data.assessed} assessed · {data.approved} approved</p>}
          <Button asChild variant="outline" size="sm"><Link href={studentHref("tasks", enrollment.id)}>Open Tasks <ArrowRight size={15} aria-hidden="true" /></Link></Button>
        </section>
        <section><h3>Offer Letter</h3><p>{data.offer?.student_storage_path ? "Your internship offer is available." : data.offer ? "Issued. The download file is not attached yet." : "No offer letter has been issued."}</p>
          {data.offer?.student_storage_path && <Button asChild variant="outline" size="sm"><a href={"/student/documents/" + data.offer.id + "?enrollment=" + enrollment.id}><Download size={15} aria-hidden="true" /> Download Your Offer Letter</a></Button>}
        </section>
      </div>
    </Card>
    <Card className="student-card"><h2>Upcoming deadlines</h2>
      {data.entries.length ? <ul className="student-deadlines">{data.entries.map((entry) => <li key={entry.id}>
        <div><EventName entry={entry} enrollment={enrollment.id} /><time dateTime={entry.when}>{deadlineLabel(entry.when)}</time></div>
        <span className="student-state" data-status={entry.status}>{labels[entry.status]}</span>
      </li>)}</ul> : <p className="student-muted">No upcoming assignments or milestones have been published for this enrollment.</p>}
    </Card>
  </StudentShell>;
}

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export async function ScheduleView({ context, date }: { context: StudentContext; date?: string }) {
  const today = dateKey(new Date());
  const selected = calendarKey(date, today);
  const start = weekStart(selected);
  const days = weekdays.map((weekday, i) => ({ weekday, date: shiftDay(start, i) }));
  const enrollment = context.enrollment.id;
  const { entries } = await studentTimeline(context, istMidnight(start), istMidnight(shiftDay(start, 7)));
  const eventsByDay = new Map(days.map((day) => [day.date, [] as Entry[]]));
  for (const entry of entries) eventsByDay.get(dateKey(new Date(entry.when)))?.push(entry);
  return <StudentShell context={context} section="schedule">
    <Card className="student-card">
      <div className="student-calendar-header">
        <div><h2>Weekly Schedule</h2><p className="student-muted">All times in IST</p></div>
        <div className="student-week-controls">
          <Button asChild variant="outline" size="icon"><Link aria-label="Previous week" href={studentHref("schedule", enrollment, { date: shiftDay(start, -7) })}><ChevronLeft size={17} /></Link></Button>
          <Button asChild variant="outline" size="sm"><Link href={studentHref("schedule", enrollment)}>Today</Link></Button>
          <form className="student-date-form" action="/student/schedule">
            <input type="hidden" name="enrollment" value={enrollment} />
            <label className="sr-only" htmlFor="student-calendar-date">Choose a date</label>
            <input key={selected} id="student-calendar-date" type="date" name="date" defaultValue={selected} min="1901-01-01" max="9998-12-31" required />
            <Button type="submit" variant="outline" size="sm">Go</Button>
          </form>
          <p className="student-week-range">{dayLabel(start, true)} – {dayLabel(days[6].date, true)}</p>
          <Button asChild variant="outline" size="icon"><Link aria-label="Next week" href={studentHref("schedule", enrollment, { date: shiftDay(start, 7) })}><ChevronRight size={17} /></Link></Button>
        </div>
      </div>
      <ol className="student-calendar">
        {days.map((day) => <li className="student-day" key={day.date} data-today={day.date === today}>
          <span className="student-weekday">{day.weekday}</span>
          <time aria-current={day.date === today ? "date" : undefined} dateTime={day.date}>{Number(day.date.slice(-2))}</time>
          <ul>{eventsByDay.get(day.date)?.map((entry) => <li className="student-calendar-event" data-status={entry.status} key={entry.id}>
            <EventName entry={entry} enrollment={enrollment} /><small>{labels[entry.status]}</small>
          </li>)}</ul>
        </li>)}
      </ol>
      {entries.length === 0 && <p className="student-muted student-calendar-message">No events have been published for this week.</p>}
    </Card>
  </StudentShell>;
}
