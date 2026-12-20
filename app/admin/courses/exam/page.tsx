import Link from "next/link";
import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { indiaTime, examWindowOpen, type ExamSchedule } from "@/lib/exam-model";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import {
  ScheduleForm,
  ExamGradeForm,
  ExamReasonForm,
  QuestionForm,
  BankImportForm,
  type BankQuestion,
} from "@/components/exam-staff-forms";
import "../../admin.css";
import "../../../courses/course.css";
export const dynamic = "force-dynamic";
type StaffAttempt = {
  external_review?: { review_notes: string; interpretation: string; reviewed_at: string } | null;
  id: string;
  enrollment_id: string;
  certificate_name: string;
  attempt_no: number;
  status: string;
  started_at: string;
  deadline: string;
  timed_out: boolean;
  mcq_marks: number | null;
  operation_path: string | null;
  operation_verified: boolean;
  operation_incomplete: boolean;
  observation: string;
  total_marks: number | null;
  operation_marks: number | null;
  graded_at: string | null;
  feedback: string | null;
};
export default async function AssessmentAdmin() {
  const access = (await accountAccess()).status;
  if (access === "mfa") redirect("/staff/mfa");
  if (!["admin", "reviewer"].includes(access)) redirect("/staff/login");
  const db = await sessionDb();
  if (!db) redirect("/staff/login");
  const [user, result, dataset] = await Promise.all([
    db.auth.getUser(),
    db.rpc("ssg_exam_staff", { p_action: "read", p_data: {} }),
    db.from("course_datasets").select("approved_at,courses!inner(slug)")
      .eq("courses.slug", "power-bi-applied-analytics").maybeSingle(),
  ]);
  const data = result.data as {
    server_now: string;
    schedules: ExamSchedule[];
    attempts: StaffAttempt[];
    bank: BankQuestion[];
  } | null;
  return (
    <AdminShell
      view="courses"
      email={user.data.user?.email ?? "Staff"}
      courseOnly={access === "reviewer"}
    >
      <p className="eyebrow">Power BI / Assessment operations</p>
      <h1>Schedule, assess and publish</h1>
      <Link className="course-file-link" href="/admin/courses">
        ← Coursework review queue
      </Link>
      {result.error || !data ? (
        <Card className="course-panel">
          <h2>Assessment release unavailable</h2>
          <p>
            The assessment migration must be installed in the test environment
            before these controls can be used.
          </p>
        </Card>
      ) : (
        <>
          <Card className="course-panel">
            <h2>Exam release checklist</h2>
            <ul className="course-brief-list">
              <li>{dataset.data?.approved_at ? "✓ Classroom workbook published" : "○ Classroom workbook needs administrator approval"}</li>
              <li>{data.bank.filter((q) => q.active).length} active questions · Required topic split: 6 Power Query, 6 modeling, 8 DAX, 6 visual design, 4 interpretation</li>
              <li>{examWindowOpen(data.schedules.filter((s) => s.published), Date.parse(data.server_now))
                ? "✓ Published window is open for approved learners"
                : "○ Publish an open assessment window before learners can start"}</li>
            </ul>
            <Link className="course-file-link" href="/admin/courses">Manage classroom workbook and coursework approvals</Link>
            <p>Each learner still needs both external certificates and all three assignments approved. Passing results automatically issue one certificate with a unique ID and public verification; no store purchase is required.</p>
          </Card>
          <Card className="course-panel">
            <h2>Schedule a window</h2>
            <ScheduleForm />
          </Card>
          <details className="course-panel">
            <summary>
              Existing assessment windows ({data.schedules.length})
            </summary>
            {data.schedules.map((schedule) => (
              <div key={schedule.id}>
                <h3>{schedule.title}</h3>
                <p>
                  {indiaTime(schedule.opens_at)} to{" "}
                  {indiaTime(schedule.last_start_at)} ·{" "}
                  {schedule.published ? "Published" : "Draft"}
                </p>
                <ScheduleForm schedule={schedule} />
              </div>
            ))}
          </details>
          <h2>Assessment review queue</h2>
          <p>
            Latest 100 attempts. Question scores remain private to staff until a
            dashboard result is published. Regrading revokes an existing
            credential until the result and eligibility are resolved.
          </p>
          <div className="course-review-queue">
            {data.attempts.map((attempt) => (
              <Card className="course-panel" key={attempt.id}>
                <h2>
                  <bdi>{attempt.certificate_name}</bdi> · Attempt{" "}
                  {attempt.attempt_no}
                </h2>
                <p>
                  {attempt.status.replaceAll("_", " ")} · Started{" "}
                  {indiaTime(attempt.started_at)} · Deadline{" "}
                  {indiaTime(attempt.deadline)}
                </p>
                <p>
                  Questions: {attempt.mcq_marks ?? "Awaiting submission"}/60
                  {attempt.total_marks !== null
                    ? ` · Practical ${attempt.operation_marks}/40 · Published total ${attempt.total_marks}/100${attempt.operation_incomplete ? " — incomplete practical, certificate unavailable" : ""}`
                    : ""}
                </p>
                <p>
                  {attempt.operation_path
                    ? `Dashboard ${attempt.operation_verified ? "verified" : "awaiting server verification"}`
                    : attempt.external_review ? "Dashboard reviewed outside portal (recorded staff review)" : "Missing dashboard"}
                  {attempt.timed_out ? " · Timed out" : ""}
                </p>
                {attempt.operation_path && (
                  <Link
                    className="course-file-link"
                    href={`/courses/exam-file/${attempt.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Download private exam .pbix
                  </Link>
                )}
                <p className="course-preserve">
                  Observation: {attempt.observation || "Missing"}
                </p>
                {attempt.external_review && <details><summary>Recorded external review</summary>
                  <p className="course-preserve">{attempt.external_review.review_notes}</p>
                  <p className="course-preserve">Learner interpretation: {attempt.external_review.interpretation}</p>
                  <p>{indiaTime(attempt.external_review.reviewed_at)}</p>
                </details>}
                {['under_review','finalized'].includes(attempt.status) && (
                  <ExamGradeForm
                    id={attempt.id}
                    key={`${attempt.id}:${attempt.graded_at ?? 'pending'}`}
                    mcqMarks={attempt.mcq_marks ?? 0}
                    correction={attempt.status === "finalized"}
                    gradedAt={attempt.graded_at ?? undefined}
                    incomplete={
                      !attempt.operation_path ||
                      attempt.observation.trim().length < 10
                    }
                  />
                )}
                <details>
                  <summary>Authorized result and retake actions</summary>
                  {attempt.status === "finalized" && (
                    <ExamReasonForm
                      mode="reopen_result"
                      attemptId={attempt.id}
                      enrollmentId={attempt.enrollment_id}
                    />
                  )}{" "}
                  {attempt.status !== "in_progress" && (
                    <ExamReasonForm
                      mode="retake"
                      attemptId={attempt.id}
                      enrollmentId={attempt.enrollment_id}
                    />
                  )}{" "}
                  {access === "admin" && attempt.status === "finalized" && (
                    <ExamReasonForm
                      mode="restore_credential"
                      attemptId={attempt.id}
                      enrollmentId={attempt.enrollment_id}
                    />
                  )}
                </details>
              </Card>
            ))}
          </div>
          {!data.attempts.length && <p>No assessment attempts yet.</p>}
          {access === "admin" && (
            <Card className="course-panel">
              <h2>Private question bank</h2>
              <BankImportForm />
              {data.bank.map((q) => (
                <details key={q.id}>
                  <summary>
                    {q.code} · {q.topic.replaceAll("_", " ")}
                  </summary>
                  <QuestionForm question={q} />
                </details>
              ))}
            </Card>
          )}
        </>
      )}
    </AdminShell>
  );
}
