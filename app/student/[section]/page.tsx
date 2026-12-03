import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { StudentShell } from "@/components/student/shell";
import { ScheduleView } from "@/components/student/views";
import { ResourcesView, TasksView } from "@/components/student/learning-views";
import { studentContext } from "@/lib/student/data";
import { firstString, studentTabs, type StudentQuery } from "@/lib/student/routes";

type LearningQuery = StudentQuery & { week?: string | string[]; category?: string | string[] };

export default async function StudentSection({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<LearningQuery> }) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  const tab = studentTabs.find(([slug]) => slug === section && slug !== "today");
  if (!tab) notFound();
  const [slug, label] = tab;
  const context = await studentContext(firstString(query.enrollment));
  if (slug === "schedule") return <ScheduleView context={context} date={firstString(query.date)} />;
  if (slug === "tasks") return <TasksView context={context} requestedWeek={firstString(query.week)} assignment={firstString(query.assignment)} />;
  if (slug === "resources") return <ResourcesView context={context} category={firstString(query.category)} requestedWeek={firstString(query.week)} />;
  return <StudentShell context={context} section={slug}>
    <Card className="student-card student-boundary"><h2>{label} is coming in a later release</h2><p className="student-muted">Today, Schedule, Tasks and Resources are available for this enrollment.</p></Card>
  </StudentShell>;
}
