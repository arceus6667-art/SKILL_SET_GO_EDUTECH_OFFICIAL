import { CourseTabs } from "@/components/course-tabs";
import { CourseAcademicProvider, CourseLeaderboard, CourseResultSummary } from "@/components/course-academic-status";
import type { AcademicStatus } from "@/lib/course-academic";
import { courseTab } from "@/lib/course-navigation";
import { CourseWorkspace, CoursePanel, CourseProgressSummary } from "@/components/course-workspace";
import { courseRegistration } from "@/lib/course-registration";
import { CourseStore } from "@/components/course-store";
import { getStoreState } from "@/lib/store-server";
import { cashfreeConfig } from "@/lib/cashfree";
import { ThemeSwitch } from "@/components/site-nav";
import { CourseExamSection } from "@/components/course-exam-section";
import { CourseCertificate } from "@/components/course-certificate";
import { CourseAssignments } from "@/components/course-assignments";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, LockKeyhole } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { GoogleSignIn } from "@/components/auth/forms";
import { CertificateNameForm } from "@/components/course-forms";
import { CourseExternal2Notice } from "@/components/course-external2-notice";
import { CourseMilestones } from "@/components/course-milestones";
import { signOut } from "@/app/login/actions";
import { getCourseState, getPowerBi } from "@/lib/course-data";
import {
  coursePortal,
  courseProgress,
  external2Course,
  needsExternal2AlternativeNotice,
} from "@/lib/course-model";
import { hasGateway, sessionDb } from "@/lib/supabase/server";
import "../../course.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "My Power BI course",
  robots: { index: false, follow: false },
};

export default async function CoursePortalPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; order_id?: string }>;
}) {
  const [state, course, query] = await Promise.all([
    getCourseState(),
    getPowerBi(),
    searchParams,
  ]);
  if (state.kind === "signed-out") redirect("/courses");
  if (state.kind === "registration") redirect(courseRegistration);
  if (state.kind !== "ready" || !course)
    return (
      <section className="frame section course-area">
        <Card className="course-panel">
          <h1>Continue to your course</h1>
          <p>
            Use your Google account to open Power BI Applied Analytics. If
            access remains unavailable, contact staff.
          </p>
          <GoogleSignIn enabled={hasGateway} returnTo={coursePortal} />
        </Card>
      </section>
    );
  const { enrollment, evidence, exam, user, certificate } = state;
  const active = courseTab(query.tab);
  const [storeState, academic] = await Promise.all([
    getStoreState(),
    sessionDb().then(db => db?.rpc("ssg_course_academic_status")).then(result => result?.data as AcademicStatus | null ?? null),
  ]);
  let paymentMode: string | null = null;
  try {
    paymentMode = cashfreeConfig().mode;
  } catch {}
  const progress = courseProgress(evidence, exam);
  const confirmed = Boolean(enrollment.name_confirmed_at);
  const external2 = external2Course(course.config);
  const showExternal2Notice =
    confirmed &&
    Boolean(external2) &&
    needsExternal2AlternativeNotice(evidence, course.config);
  const firstMissing = progress.milestones.findIndex((complete) => !complete);
  const nextHref =
    firstMissing < 0
      ? `${coursePortal}?tab=home`
      : firstMissing < 2
        ? `${coursePortal}?tab=progress#external_${firstMissing + 1}`
        : `${coursePortal}?tab=tasks${firstMissing === 2 ? "" : "#final-exam"}`;
  const nextLabel =
    firstMissing < 0
      ? "View certificate status"
      : firstMissing < 2
        ? evidence.find((e) => e.slot === `external_${firstMissing + 1}`)
            ?.status === "pending_review"
          ? "Certificate pending review — view learning"
          : "Continue external learning"
        : firstMissing === 2
          ? "View practical assignments"
          : "View final assessment status";
  return (
    <CourseAcademicProvider initial={academic}><CourseWorkspace initialTab={active}><section className="frame course-area course-workspace">
      <div className="course-workspace-top">
        <details className="course-account">
          <summary>{user.email}</summary>
          <Link href={`${coursePortal}?tab=settings`} prefetch={false}>My course profile</Link>
          <form action={signOut}>
            <Button type="submit" variant="ghost">
              Sign out
            </Button>
          </form>
        </details>
      </div>
      <p className="eyebrow">Skill Set Go Edutech / Student portal</p>
      <h1>Power BI Applied Analytics</h1>
      <p className="course-subtitle">
        {confirmed ? (
          <>
            Welcome, <bdi>{enrollment.certificate_name}</bdi>.
          </>
        ) : (
          "Let’s get your certificate name right."
        )}{" "}
        · 28 estimated learning hours
      </p>
      {confirmed && <CourseTabs active={active} />}
      {!confirmed ? (
        <Card className="course-panel course-onboarding">
          <span className="course-symbol">
            <LockKeyhole size={24} aria-hidden="true" />
          </span>
          <h2>Confirm your official name</h2>
          <p>
            This is how your name will appear on your Skill Set Go Edutech
            certificate. Your verified Google email stays unchanged. Course
            links unlock after confirmation.
          </p>
          <CertificateNameForm email={user.email ?? ""} />
          <p>
            You can correct your name in Settings before your certificate is
            issued.
          </p>
        </Card>
      ) : (
        <>
          {showExternal2Notice && external2 && (
            <CourseExternal2Notice
              enrollmentId={enrollment.id}
              course={external2}
            />
          )}
          <CourseProgressSummary>
            <Card className="course-progress-card">
              <div className="course-progress-heading">
                <div>
                  <p className="eyebrow">Your learning journey</p>
                  <h2>{progress.complete} of 4 milestones complete</h2>
                </div>
                <strong>{progress.percent}%</strong>
              </div>
              <div
                className="course-progress-track"
                role="progressbar"
                aria-label="Power BI course completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.percent}
                aria-valuetext={`${progress.percent} percent; ${progress.complete} of 4 milestones complete`}
              >
                <span style={{ width: `${progress.percent}%` }} />
              </div>
              <p>
                Each approved milestone contributes 25%. Uploading alone does
                not mark a milestone complete.
              </p>
              <Button asChild variant="accent">
                <Link href={nextHref} prefetch={false}>
                  {nextLabel} <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </Button>
            </Card>
          </CourseProgressSummary>
          <CoursePanel id="progress">
            <CourseMilestones
              config={course.config}
              evidence={evidence}
              exam={exam}
              versions={state.versions}
            />
          </CoursePanel>
          <CoursePanel id="tasks">
            <CourseResultSummary pendingOnly />
            <CourseAssignments
              evidence={evidence}
              datasetReady={Boolean(state.dataset?.approved_at)}
              versions={state.versions}
            />
            <section id="final-exam">
              <CourseExamSection approvals={evidence} />
            </section>
          </CoursePanel>
          <CoursePanel id="home"><CourseResultSummary /><CourseCertificate /><CourseLeaderboard /></CoursePanel>
          <CoursePanel id="stores">
            {storeState ? (
              <CourseStore
                state={storeState}
                mode={paymentMode}
                returnOrder={query.order_id}
              />
            ) : (
              <Card className="course-panel">
                <h2>Stores</h2>
                <p>
                  Stores could not be loaded. Please retry. Your course is still
                  available.
                </p>
              </Card>
            )}
          </CoursePanel>
          <CoursePanel id="settings">
            <Card className="course-panel">
              <h2>Settings</h2>
              <Link className="course-file-link" href={`${courseRegistration}?edit=1`}>Edit registration details</Link>
              <p>
                <bdi>{enrollment.certificate_name}</bdi> · {user.email}
              </p>
              <div className="course-workspace-top">
                <span>Theme preference</span>
                <ThemeSwitch />
              </div>
              <form action={signOut}>
                <Button variant="outline">Sign out</Button>
              </form>
              <p>
                Your Google identity is verified. Changes here affect this
                course’s certificate name only.
              </p>
              {certificate ? (
                <>
                  <p>Your issued certificate name is locked.</p>
                  <Button asChild variant="outline">
                    <Link href="/contact">
                      Contact staff for a name correction
                    </Link>
                  </Button>
                </>
              ) : (
                <CertificateNameForm
                  email={user.email ?? ""}
                  name={enrollment.certificate_name ?? ""}
                />
              )}
            </Card>
          </CoursePanel>
        </>
      )}
    </section></CourseWorkspace></CourseAcademicProvider>
  );
}
