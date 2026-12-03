import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StudentShell } from "@/components/student/shell";
import { ResourceAccordion, ResourceList } from "@/components/student/resource-list";
import { SubmissionEditor } from "@/components/student/submission-editor";
import { deadlineLabel } from "@/lib/student/calendar";
import type { StudentContext } from "@/lib/student/data";
import { assignmentDetails, assignmentWork, learningModules, learningResources, type Attempt, type Resource } from "@/lib/student/learning";
import { resourceCategories, submissionLabels, validateWorkUrl } from "@/lib/student/learning-format";
import { studentHref } from "@/lib/student/routes";

const panels = [["objectives", "Learning objectives"], ["instructions", "Instructions"], ["practical_tasks", "Practical tasks"], ["deliverables", "Expected deliverables"], ["submission_requirements", "Submission requirements"]] as const;
const asWeek = (raw?: string) => raw && /^\d{1,2}$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 52 ? Number(raw) : undefined;

function Attempts({ attempts, enrollment }: { attempts: Attempt[]; enrollment: string }) {
  const submitted = attempts.filter((attempt) => attempt.status !== "draft");
  const approved = submitted.flatMap((attempt) => attempt.reviews).filter((review) => review.status === "approved").sort((a, b) => Date.parse(b.reviewed_at) - Date.parse(a.reviewed_at))[0];
  if (!submitted.length) return <p className="student-muted">{attempts.length ? "Draft" : "Not started"}</p>;
  return <section className="learning-attempts">
    <h3>Submission history</h3>
    {approved && <p className="student-muted">Latest approved assessment · {approved.marks === null ? "Marks not recorded" : approved.marks + " / " + approved.max_marks}</p>}
    {submitted.map((attempt, i) => {
      const latest = attempt.reviews[0];
      return <details key={attempt.id} className="learning-accordion" open={i === 0 ? true : undefined}>
        <summary>Attempt {attempt.attempt} <span>{submissionLabels[attempt.status]}</span></summary>
        <div>
          {attempt.submitted_at && <p>Submitted · {deadlineLabel(attempt.submitted_at)}</p>}
          {latest && <>
            <p>Review status · {submissionLabels[latest.status]}</p>
            {latest.marks !== null && <p>Marks / {latest.max_marks}: {latest.marks}</p>}
            {latest.feedback && <p className="learning-copy">Feedback · {latest.feedback}</p>}
            {latest.requirements && <p className="learning-copy">Revision requirements · {latest.requirements}</p>}
          </>}
          {attempt.notes && <p className="learning-copy">Notes · {attempt.notes}</p>}
          {attempt.written_report && <p className="learning-copy">{attempt.written_report}</p>}
          <ul className="learning-file-links">
            {attempt.files.map((file) => <li key={file.id}><a href={"/student/files?" + new URLSearchParams({ kind: "submission", enrollment, id: file.id })}>{file.original_name}</a></li>)}
            {Object.entries(attempt.links).map(([kind, value]) => { const href = validateWorkUrl(value, kind); return href && <li key={kind}><a href={href} target="_blank" rel="noopener noreferrer">{kind === "github" ? "GitHub" : kind === "drive" ? "Google Drive" : "Project demo"}</a></li>; })}
          </ul>
          {attempt.reviews.length > 1 && <ul className="learning-review-history">{attempt.reviews.slice(1).map((review) => <li key={review.id}><strong>{submissionLabels[review.status]}</strong> · {deadlineLabel(review.reviewed_at)}{review.marks !== null && <> · {review.marks} / {review.max_marks}</>}{review.feedback && <p className="learning-copy">{review.feedback}</p>}{review.requirements && <p className="learning-copy">{review.requirements}</p>}</li>)}</ul>}
        </div>
      </details>;
    })}
  </section>;
}

export async function TasksView({ context, requestedWeek, assignment }: { context: StudentContext; requestedWeek?: string; assignment?: string }) {
  const work = await assignmentWork(context);
  const enrollment = context.enrollment.id;
  const selectedTask = work.assignments.find((item) => item.id === assignment);
  const selectedModule = selectedTask ? work.modules.find((item) => item.id === selectedTask.module_id) : undefined;
  const week = selectedModule?.week_number ?? asWeek(requestedWeek) ?? 1;
  const weeks = [...new Set([1, 2, 3, 4, ...work.modules.map((item) => item.week_number)])].sort((a, b) => a - b);
  const weeklyModule = work.modules.find((item) => item.week_number === week);
  const tasks = work.assignments.filter((item) => item.module_id === weeklyModule?.id);
  const displayed = selectedTask ? [...tasks.filter((item) => item.id === selectedTask.id), ...tasks.filter((item) => item.id !== selectedTask.id)] : tasks;
  const details = await Promise.all(displayed.map((task) => assignmentDetails(context, task.id, work)));
  const topic = weeks.length === 4 ? "Four-week internship roadmap" : "Internship roadmap";
  const now = new Date();
  return <StudentShell context={context} section="tasks">
    <Card className="student-card learning-card">
      <h2>{topic}</h2>
      <nav className="learning-week-tabs" aria-label="Internship weeks">
        {weeks.map((number) => <Link className={"button button-sm " + (number === week ? "learning-week-active" : "button-outline")} key={number} aria-current={number === week ? "page" : undefined} href={studentHref("tasks", enrollment) + "&week=" + number}>Week {number}</Link>)}
      </nav>
      {weeklyModule && <p className="student-muted">{weeklyModule.title}</p>}
      {assignment && !selectedTask && <p className="student-muted">This assignment is unavailable for the selected enrollment.</p>}
      {displayed.length === 0 && <p className="student-muted">No assignments have been published for week {week}.</p>}
      {displayed.map((task, i) => {
        const { attempts, links, resources } = details[i];
        const latest = attempts[0];
        const methods = (task.submission_methods ?? []) as string[];
        const overdue = Boolean(task.due_at && Date.parse(task.due_at) < now.getTime());
        const locked = overdue && task.deadline_policy === "strict";
        const canEdit = !!methods.length && !locked && (!latest || ["draft", "withdrawn", "revision_required"].includes(latest.status));
        const canWithdraw = !!task.withdrawal_allowed && ["submitted", "resubmitted"].includes(latest?.status ?? "");
        const guides = resources.filter((resource) => links.get(resource.id));
        return <article className="learning-task" key={task.id}>
          <h3>{task.title}</h3>
          <div className="learning-task-meta">
            {task.due_at && <span>Deadline · {deadlineLabel(task.due_at)}</span>}
            <span>Maximum marks · {task.max_marks}</span>
            {overdue && <span className="student-state">{locked ? "Strict deadline passed" : "Overdue · late submissions accepted"}</span>}
          </div>
          {panels.map(([field, label]) => task[field] && <section className="learning-task-copy" key={field}><h4>{label}</h4><p className="learning-copy">{task[field]}</p></section>)}
          {guides.length > 0 && <ResourceList resources={guides} enrollment={enrollment} />}
          <Attempts attempts={attempts} enrollment={enrollment} />
          {locked && <p className="student-muted">This assignment does not accept late submissions.{task.extensions_allowed && <> <Link href={studentHref("support", enrollment)}>Contact workspace support</Link> or use the <Link href="/contact">academy contact form</Link> to ask about an extension.</>}</p>}
          <SubmissionEditor key={task.id} enrollment={enrollment} assignment={task.id} methods={methods} maxBytes={task.max_file_bytes} draft={latest?.status === "draft" ? latest : undefined} latestStatus={latest?.status} canEdit={canEdit} canWithdraw={canWithdraw} />
          <ResourceAccordion resources={resources} enrollment={enrollment} />
        </article>;
      })}
    </Card>
  </StudentShell>;
}

export async function ResourcesView({ context, category, requestedWeek }: { context: StudentContext; category?: string; requestedWeek?: string }) {
  const [all, modules] = await Promise.all([learningResources(context), learningModules(context)]);
  const enrollment = context.enrollment.id;
  const week = asWeek(requestedWeek);
  const moduleId = modules.find((item) => item.week_number === week)?.id;
  const filtered = all.filter((item) => (!category || !Object.hasOwn(resourceCategories, category) || item.category === category) && (!week || item.module_id === moduleId));
  const groups: [string, Resource[]][] = [
    ["General internship resources", filtered.filter((item) => !item.domain_id && !item.batch_id && !item.module_id)],
    ["Domain resources", filtered.filter((item) => item.domain_id && !item.batch_id && !item.module_id)],
    ["Week-specific resources", filtered.filter((item) => item.module_id)],
    ["Batch-specific resources", filtered.filter((item) => item.batch_id && !item.module_id)],
  ];
  return <StudentShell context={context} section="resources"><Card className="student-card learning-card">
    <h2>Domain resources</h2>
    <ResourceAccordion resources={filtered.filter((item) => ["guide", "dataset", "book"].includes(item.category))} enrollment={enrollment} />
    {all.length === 0 ? <p className="student-muted">No resources have been published for your domain.</p> : <>
      <form className="learning-resource-filters" action="/student/resources">
        <input type="hidden" name="enrollment" value={enrollment} />
        <label>Category<select name="category" defaultValue={category ?? ""}><option value="">All categories</option>{Object.entries(resourceCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Week<select name="week" defaultValue={week ?? ""}><option value="">All weeks</option>{modules.map((item) => <option value={item.week_number} key={item.id}>Week {item.week_number}</option>)}</select></label>
        <Button type="submit" variant="outline" size="sm">Apply filters</Button>
        <Link href={studentHref("resources", enrollment)}>Clear filters</Link>
      </form>
      {!filtered.length && <p className="student-muted">No resources match these filters.</p>}
      {groups.filter(([, resources]) => resources.length).map(([title, resources]) => <section className="learning-resource-group" key={title}><h3>{title}</h3><ResourceList resources={resources} enrollment={enrollment} /></section>)}
    </>}
  </Card></StudentShell>;
}
