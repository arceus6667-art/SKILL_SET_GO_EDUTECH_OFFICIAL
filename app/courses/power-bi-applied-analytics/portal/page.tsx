import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, LockKeyhole } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { GoogleSignIn } from "@/components/auth/forms";
import { CertificateNameForm } from "@/components/course-forms";
import {
  CourseMilestones,
  CourseSubmission,
} from "@/components/course-milestones";
import { signOut } from "@/app/login/actions";
import { getCourseState, getPowerBi } from "@/lib/course-data";
import { coursePortal, courseProgress, reviewLabel } from "@/lib/course-model";
import { hasGateway } from "@/lib/supabase/server";
import "../../course.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "My Power BI course",
  robots: { index: false, follow: false },
};
const tabs = ["Overview", "Assignments", "Exam", "Certificate", "Profile"];

export default async function CoursePortalPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [state, course, query] = await Promise.all([
    getCourseState(),
    getPowerBi(),
    searchParams,
  ]);
  if (state.kind === "signed-out") redirect("/courses");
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
  const active =
    tabs.find((tab) => tab.toLowerCase() === query.tab) ?? "Overview";
  const progress = courseProgress(evidence, exam);
  const confirmed = Boolean(enrollment.name_confirmed_at);
  const firstMissing = progress.milestones.findIndex((complete) => !complete);
  const nextHref =
    firstMissing < 0
      ? `${coursePortal}?tab=certificate`
      : firstMissing < 2
        ? `${coursePortal}#external_${firstMissing + 1}`
        : `${coursePortal}?tab=${firstMissing === 2 ? "assignments" : "exam"}`;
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
    <section className="frame course-area course-workspace">
      <div className="course-workspace-top">
        <Link href="/courses">← Courses</Link>
        <details className="course-account">
          <summary>{user.email}</summary>
          <Link href={`${coursePortal}?tab=profile`}>My course profile</Link>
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
      <nav className="course-tabs" aria-label="Course navigation">
        {tabs.map((tab) => (
          <Link
            key={tab}
            href={`${coursePortal}?tab=${tab.toLowerCase()}`}
            aria-current={active === tab ? "page" : undefined}
          >
            {tab}
          </Link>
        ))}
      </nav>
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
            You can correct your name in Profile before your certificate is
            issued.
          </p>
        </Card>
      ) : (
        <>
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
              Each approved milestone contributes 25%. Uploading alone does not
              mark a milestone complete.
            </p>
            <Button asChild variant="accent">
              <Link href={nextHref}>
                {nextLabel} <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </Button>
          </Card>
          {active === "Overview" && (
            <CourseMilestones
              config={course.config}
              evidence={evidence}
              exam={exam}
            />
          )}
          {active === "Assignments" && (
            <Card className="course-panel">
              <h2>Power BI Practical</h2>
              <p>
                9 h 12 min · Three assignments count as one milestone.
                Assignment briefs and assessment rules will be published in the
                next course phase. Submissions remain saved independently.
              </p>
              {[1, 2, 3].map((n) => (
                <div className="course-assignment" key={n}>
                  <h3>Practical assignment {n}</h3>
                  <p>
                    Upload your assignment PDF when your staff-provided brief is
                    ready.
                  </p>
                  <CourseSubmission
                    slot={`practical_${n}`}
                    evidence={evidence.find((e) => e.slot === `practical_${n}`)}
                    label={`Assignment ${n} PDF`}
                  />
                </div>
              ))}
            </Card>
          )}
          {active === "Exam" && (
            <Card className="course-panel">
              <h2>Final Examination</h2>
              <p>2 hours · 30 questions · One dashboard operation</p>
              <span className="course-status">
                {reviewLabel[exam?.status ?? "not_available"]}
              </span>
              <p>
                The examination workspace and dashboard assessment will be
                introduced in the assessment phase. Your saved exam result will
                update this milestone after a verified pass.
              </p>
            </Card>
          )}
          {active === "Certificate" && (
            <Card className="course-panel">
              <h2>Your course certificate</h2>
              <p>Issued by {course.config.issuer}</p>
              <div className="course-name-preview">
                <span>Certificate name</span>
                <strong>
                  <bdi>{enrollment.certificate_name}</bdi>
                </strong>
                <small>Power BI Applied Analytics</small>
              </div>
              {certificate ? (
                <p>
                  Issued{" "}
                  {new Date(certificate.issued_at).toLocaleDateString("en-IN")}{" "}
                  · {certificate.document_number}. Contact staff to obtain your
                  document or request a correction.
                </p>
              ) : (
                <p>
                  {progress.complete === 4
                    ? "All learning milestones are complete. Certificate issuance will be available in the credential phase."
                    : "Complete all four milestones to meet the learning requirements. Certificate issuance will be available in the credential phase."}
                </p>
              )}
            </Card>
          )}
          {active === "Profile" && (
            <Card className="course-panel">
              <h2>Course profile</h2>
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
          )}
        </>
      )}
    </section>
  );
}
