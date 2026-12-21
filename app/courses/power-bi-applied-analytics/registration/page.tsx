import { redirect } from "next/navigation";
import { courseSession } from "@/lib/course-data";
import { coursePortal } from "@/lib/course-model";
import { CourseRegistrationForm } from "@/components/course-registration";
import { navigationSession } from "@/lib/navigation-server";
import { workspaceHome } from "@/lib/navigation-model";
import type { RegistrationState } from "@/lib/course-registration";
import "../../course.css";
import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { ThemeSwitch } from "@/components/site-nav";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Complete your course registration",
  robots: { index: false, follow: false },
};
export default async function Registration({searchParams}:{searchParams:Promise<{edit?:string}>}) {
  const nav = await navigationSession();
  if (["admin", "reviewer", "mfa"].includes(nav.kind))
    redirect(workspaceHome(nav));
  const { db, user } = await courseSession();
  if (!db || !user?.email_confirmed_at) redirect("/courses");
  const enrolled = await db.rpc("ssg_course_action", {
    p_action: "enroll",
    p_data: {},
  });
  if (enrolled.error) redirect("/courses");
  const result = await db.rpc("ssg_course_registration", {
    p_action: "state",
    p_data: {},
  });
  if (result.data?.completed && (await searchParams).edit !== "1") redirect(coursePortal + "?tab=home");
  return (
    <section className="frame course-area course-workspace">
      <div className="course-workspace-top">
        <ThemeSwitch />
        <form action={signOut}><Button variant="outline">Sign out</Button></form>
      </div>
      <p className="eyebrow">
        Skill Set Go Edutech / Power BI Applied Analytics
      </p>
      <h1>{result.data?.completed ? "Edit your registration details" : "Complete your registration"}</h1>
      <p className="section-intro">
        Confirm your details and certificate name, then review the current
        policies to enter your course.
      </p>
      {result.error ? (
        <p role="alert">
          Registration is temporarily unavailable. Please refresh to retry. Your
          course records are saved.
        </p>
      ) : (
        <CourseRegistrationForm initial={result.data as RegistrationState} />
      )}
    </section>
  );
}
