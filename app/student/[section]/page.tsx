import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { StudentShell } from "@/components/student/shell";
import { ScheduleView } from "@/components/student/views";
import { getTask, studentContext } from "@/lib/student/data";
import { firstString, studentTabs, type StudentQuery } from "@/lib/student/routes";
import { deadlineLabel } from "@/lib/student/calendar";

export default async function StudentSection({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<StudentQuery> }) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  const tab = studentTabs.find(([slug]) => slug === section && slug !== "today");
  if (!tab) notFound();
  const [slug, label] = tab;
  const context = await studentContext(firstString(query.enrollment));
  if (slug === "schedule") return <ScheduleView context={context} date={firstString(query.date)} />;
  const assignment = slug === "tasks" ? firstString(query.assignment) : undefined;
  const task = assignment ? await getTask(context, assignment) : null;
  return <StudentShell context={context} section={slug}>
    <Card className="student-card student-boundary">
      {assignment ? task ? <><h2>{task.title}</h2>{task.due_at && <p className="student-muted">Deadline · {deadlineLabel(task.due_at)}</p>}<p>Assignment instructions and submissions will be available in the next portal phase.</p></>
        : <><h2>Assignment unavailable</h2><p>This assignment is unavailable for the selected enrollment.</p></>
        : <><h2>{label} is coming in a later release</h2><p className="student-muted">Today and Schedule are available for this enrollment.</p></>}
    </Card>
  </StudentShell>;
}
