import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { getPowerBi } from "@/lib/course-data";
import { reviewLabel } from "@/lib/course-model";
import {
  practicalTasks,
  submissionSlots,
  validIssuerUrl,
  type SubmissionVersion,
  type CourseReview,
} from "@/lib/course-tasks";
import { AdminShell } from "@/components/admin-shell";
import { AdminCourseStudents } from "@/components/admin-course-students";
import { CourseConfigForm } from "@/components/course-forms";
import {
  EvidenceReview,
  CourseApprovalControls,
  ApproveClassroomDataset,
} from "@/components/course-review";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import "../admin.css";
import "../../courses/course.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Course review queue",
  robots: { index: false, follow: false },
};
export default async function CourseManagement({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    task?: string;
    status?: string;
    page?: string;
    student_q?: string;
    student_status?: string;
    students_page?: string;
  }>;
}) {
  const access = (await accountAccess()).status;
  if (access === "mfa") redirect("/staff/mfa");
  if (!["admin", "reviewer"].includes(access)) redirect("/staff/login");
  const db = await sessionDb();
  if (!db) redirect("/staff/login");
  const [course, user, query] = await Promise.all([
    getPowerBi(),
    db.auth.getUser(),
    searchParams,
  ]);
  const q = String(query.q ?? "")
      .trim()
      .slice(0, 100),
    task = submissionSlots.includes(query.task ?? "") ? query.task : "",
    status = ["pending_review", "changes_requested", "approved"].includes(
      query.status ?? "",
    )
      ? query.status
      : "";
  const page = Math.max(
    1,
    Math.min(1000, parseInt(query.page ?? "1", 10) || 1),
  );
  let learnersQuery = db
    .from("course_enrollments")
    .select("id,certificate_name,name_confirmed_at")
    .eq("course_id", course?.id ?? "00000000-0000-0000-0000-000000000000");
  if (q)
    learnersQuery = learnersQuery.ilike(
      "certificate_name",
      `%${q.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`,
    );
  const learners = await learnersQuery
    .order("created_at", { ascending: false })
    .limit(1000);
  let queueQuery = db
    .from("course_evidence")
    .select(
      "id,enrollment_id,slot,status,approval_method,feedback,current_version_id,submitted_at",
      { count: "exact" },
    )
    .in("enrollment_id", learners.data?.map((e) => e.id) ?? []);
  if (task) queueQuery = queueQuery.eq("slot", task);
  if (status) queueQuery = queueQuery.eq("status", status);
  const [queue, dataset] = await Promise.all([
    queueQuery
      .order("submitted_at", { ascending: false })
      .range((page - 1) * 20, page * 20 - 1),
    db
      .from("course_datasets")
      .select("approved_at,description,classroom_sha256")
      .eq("course_id", course?.id ?? "")
      .maybeSingle(),
  ]);
  const versions = queue.data?.length
    ? await db
        .from("course_submission_versions")
        .select("*")
        .in(
          "enrollment_id",
          queue.data.map((e) => e.enrollment_id),
        )
        .order("submitted_at", { ascending: false })
    : { data: [], error: null };
  const reviews = versions.data?.length
    ? await db
        .from("course_reviews")
        .select("*")
        .in(
          "submission_id",
          versions.data.map((v) => v.id),
        )
        .order("decided_at", { ascending: false })
    : { data: [], error: null };
  const title = (slot: string) =>
    course?.config.external_courses.find((c) => c.slot === slot)?.title ??
    practicalTasks.find((t) => t.slot === slot)?.title ??
    slot;
  const pagination = (n: number) =>
    `/admin/courses?${new URLSearchParams({ q, task: task ?? "", status: status ?? "", page: String(n) })}`;
  return (
    <AdminShell
      view="courses"
      email={user.data.user?.email ?? "Staff"}
      courseOnly={access === "reviewer"}
    >
      <p className="eyebrow">Course operations</p>
      <h1>Power BI course management</h1>
      <p>
        Submissions follow the selected approval policy. Automatic acceptance is
        recorded separately from manual academic and issuer verification.
        Decisions and times are recorded. Administrative notes stay visible to
        staff only.
      </p>
      {access === "admin" && <AdminCourseStudents query={query} />}
      {!course ||
      learners.error ||
      queue.error ||
      versions.error ||
      reviews.error ||
      dataset.error ? (
        <p role="alert">Course data could not be loaded. Please retry.</p>
      ) : (
        <>
          {access === "admin" && (
            <CourseApprovalControls
              mode={course.config.approval_mode ?? "manual"}
            />
          )}
          {access === "admin" && (
            <details className="course-panel">
              <summary>Edit external course configuration</summary>
              <CourseConfigForm config={course.config} />
            </details>
          )}
          <Card className="course-panel">
            <h2>Classroom dataset</h2>
            {dataset.data ? (
              <>
                <p>{dataset.data.description}</p>
                <div className="course-staff-actions">
                  <Link
                    className="course-file-link"
                    href="/courses/dataset"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Download classroom copy for review
                  </Link>
                  <Link
                    className="course-file-link"
                    href="/courses/dataset?source=original"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Download restricted staff original
                  </Link>
                </div>
                <p>
                  {dataset.data.approved_at
                    ? "Classroom copy approved for enrolled learners."
                    : "Pending administrator approval. Learners cannot download this copy yet."}
                </p>
                {access === "admin" && !dataset.data.approved_at && (
                  <ApproveClassroomDataset />
                )}
              </>
            ) : (
              <p>Dataset has not been installed.</p>
            )}
          </Card>
          <h2>Submission review queue</h2>
          <form className="admin-filters" method="get">
            <label>
              Learner name
              <input name="q" defaultValue={q} maxLength={100} />
            </label>
            <label>
              Task
              <select name="task" defaultValue={task}>
                <option value="">All tasks</option>
                {submissionSlots.map((slot) => (
                  <option key={slot} value={slot}>
                    {title(slot)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select name="status" defaultValue={status}>
                <option value="">All statuses</option>
                {["pending_review", "changes_requested", "approved"].map(
                  (s) => (
                    <option key={s} value={s}>
                      {reviewLabel[s]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <Button type="submit">Filter queue</Button>
          </form>
          <p>
            {queue.count ?? 0} matching current submissions. Page {page}.
            Learner search covers up to 1,000 recent matching enrollments.
          </p>
          <div className="course-review-queue">
            {queue.data?.map((row) => {
              const current = versions.data?.find(
                (v) => v.id === row.current_version_id,
              ) as SubmissionVersion | undefined;
              if (!current)
                return (
                  <p role="alert" key={row.id}>
                    Submission history is unavailable for this record.
                  </p>
                );
              const history = versions.data?.filter(
                (v) =>
                  v.enrollment_id === row.enrollment_id && v.slot === row.slot,
              ) as SubmissionVersion[];
              return (
                <Card className="course-panel" key={row.id}>
                  <p className="eyebrow">
                    {row.slot.startsWith("external_")
                      ? "External certificate"
                      : "Practical assignment"}
                  </p>
                  <h2>{title(row.slot)}</h2>
                  <p>
                    <strong>Official student name:</strong>{" "}
                    <bdi>
                      {learners.data?.find((e) => e.id === row.enrollment_id)
                        ?.certificate_name ?? "Unconfirmed"}
                    </bdi>
                  </p>
                  <p>
                    Version {current.version} ·{" "}
                    {new Date(current.submitted_at).toLocaleString("en-IN")} ·{" "}
                    {current.file_name}
                  </p>
                  <span className="course-status" data-status={row.status}>
                    {row.status === "approved" &&
                    row.approval_method !== "manual"
                      ? "Approved by policy"
                      : reviewLabel[row.status]}
                  </span>
                  <Link
                    className="course-file-link"
                    href={`/courses/evidence/${current.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Download current private evidence
                  </Link>
                  {current.issuer_url && validIssuerUrl(current.issuer_url) && (
                    <p>
                      Issuer verification URL:{" "}
                      <a
                        className="course-file-link"
                        href={current.issuer_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {current.issuer_url}
                      </a>
                    </p>
                  )}
                  {current.certificate_id && (
                    <p>Certificate ID: {current.certificate_id}</p>
                  )}
                  {current.dax_query && (
                    <div>
                      <h3>Submitted DAX query</h3>
                      <pre className="course-code">{current.dax_query}</pre>
                    </div>
                  )}
                  {current.validation_note && (
                    <p className="course-preserve">
                      Checking note: {current.validation_note}
                    </p>
                  )}
                  {current.findings && (
                    <p className="course-preserve">
                      Report findings: {current.findings}
                    </p>
                  )}
                  {row.feedback && (
                    <p>Current student feedback: {row.feedback}</p>
                  )}
                  <EvidenceReview
                    evidenceId={row.id}
                    version={current}
                    status={row.status}
                  />
                  <details>
                    <summary>
                      Submission and decision history ({history.length}{" "}
                      versions)
                    </summary>
                    {history.map((version) => (
                      <div className="course-history" key={version.id}>
                        <h3>Version {version.version}</h3>
                        <p>
                          {new Date(version.submitted_at).toLocaleString(
                            "en-IN",
                          )}{" "}
                          · {version.file_name}
                        </p>
                        <Link
                          className="course-file-link"
                          href={`/courses/evidence/${version.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Download version {version.version}
                        </Link>
                        {version.issuer_url && (
                          <p>Verification URL: {version.issuer_url}</p>
                        )}
                        {version.certificate_id && (
                          <p>Certificate ID: {version.certificate_id}</p>
                        )}
                        {version.dax_query && (
                          <pre className="course-code">{version.dax_query}</pre>
                        )}
                        {version.validation_note && (
                          <p className="course-preserve">
                            {version.validation_note}
                          </p>
                        )}
                        {version.findings && (
                          <p className="course-preserve">{version.findings}</p>
                        )}
                        {(reviews.data as CourseReview[])
                          ?.filter((r) => r.submission_id === version.id)
                          .map((review) => (
                            <div
                              className="course-review-decision"
                              key={review.id}
                            >
                              <strong>{reviewLabel[review.decision]}</strong>
                              <p>
                                {review.approval_method &&
                                review.approval_method !== "manual"
                                  ? "Policy acceptance: " +
                                    review.approval_method
                                  : "Reviewer " + review.reviewer_id}{" "}
                                ·{" "}
                                {new Date(review.decided_at).toLocaleString(
                                  "en-IN",
                                )}
                              </p>
                              <p>
                                Student feedback: {review.feedback || "None"}
                              </p>
                              <p>Staff note: {review.admin_note || "None"}</p>
                              <ul>
                                {Object.entries(review.checklist)
                                  .filter(([, value]) => value)
                                  .map(([key]) => (
                                    <li key={key}>
                                      ✓ {key.replaceAll("_", " ")}
                                    </li>
                                  ))}
                              </ul>
                            </div>
                          ))}
                      </div>
                    ))}
                  </details>
                </Card>
              );
            })}
          </div>
          {!queue.data?.length && <p>No submissions match these filters.</p>}
          <div className="admin-pagination">
            {page > 1 && <Link href={pagination(page - 1)}>← Previous</Link>}
            {(queue.count ?? 0) > page * 20 && (
              <Link href={pagination(page + 1)}>Next →</Link>
            )}
          </div>
        </>
      )}
    </AdminShell>
  );
}
