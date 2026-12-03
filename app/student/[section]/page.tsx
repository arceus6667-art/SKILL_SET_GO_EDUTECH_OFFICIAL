import Link from "next/link";
import { CommunityView } from "@/components/community/view";
import { StudentShell } from "@/components/student/shell";
import { studentHref } from "@/lib/student/routes";
import { notFound } from "next/navigation";
import { ScheduleView } from "@/components/student/views";
import { ResourcesView, TasksView } from "@/components/student/learning-views";
import { CertificationView, ProfileView, SupportView } from "@/components/student/service-views";
import { studentContext } from "@/lib/student/data";
import { firstString, studentTabs, type StudentQuery } from "@/lib/student/routes";

type WorkspaceQuery = StudentQuery & { week?: string | string[]; category?: string | string[]; page?: string | string[]; view?: string; channel?: string; communityPage?: string };

export default async function StudentSection({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<WorkspaceQuery> }) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  const tab = studentTabs.find(([slug]) => slug === section && slug !== "today");
  if (!tab) notFound();
  const [slug] = tab;
  const context = await studentContext(firstString(query.enrollment));
  switch (slug) {
    case "schedule": return <ScheduleView context={context} date={firstString(query.date)} />;
    case "tasks": return <TasksView context={context} requestedWeek={firstString(query.week)} assignment={firstString(query.assignment)} />;
    case "resources": return <ResourcesView context={context} category={firstString(query.category)} requestedWeek={firstString(query.week)} />;
    case "certification": return <CertificationView context={context} />;
    case "support": if (query.view === "community") return <StudentShell context={context} section="support"><Link href={studentHref("support", context.enrollment.id)}>Back to Private Support</Link><CommunityView query={{ channel: query.channel, communityPage: query.communityPage }} enrollment={context.enrollment.id}/></StudentShell>; return <SupportView context={context} requestedPage={firstString(query.page)} />;
    case "profile": return <ProfileView context={context} />;
    default: notFound();
  }
}
