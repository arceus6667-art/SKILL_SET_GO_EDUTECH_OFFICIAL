import Link from "next/link";
import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { getPowerBi } from "@/lib/course-data";
import { reviewLabel, type Evidence } from "@/lib/course-model";
import { AdminShell } from "@/components/admin-shell";
import { CourseConfigForm, EvidenceReview } from "@/components/course-forms";
import { Card } from "@/components/ui/card";
import "../admin.css";
import "../../courses/course.css";
export const dynamic = "force-dynamic";
export default async function CourseManagement() {
  if ((await accountAccess()).status !== "admin") redirect("/staff/login");
  const db = await sessionDb();
  const [course, user, submissions, learners] = await Promise.all([
    getPowerBi(),
    db?.auth.getUser(),
    db
      ?.from("course_evidence")
      .select("id,enrollment_id,slot,status,feedback,object_path,submitted_at")
      .order("submitted_at", { ascending: false })
      .limit(100),
    db
      ?.from("course_enrollments")
      .select("id,certificate_name,name_confirmed_at")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  return (
    <AdminShell
      view="courses"
      email={user?.data.user?.email ?? "Administrator"}
    >
      <p className="eyebrow">Course operations</p>
      <h1>Power BI Applied Analytics</h1>
      <p>
        Issuer: Skill Set Go Edutech · Program estimate: 28 hours. Check
        external catalog titles, durations and destination links before sharing
        updates.
      </p>
      {!course || submissions?.error || learners?.error ? (
        <p role="alert">Course data is unavailable. Please retry.</p>
      ) : (
        <>
          <details className="course-panel">
            <summary>Edit external course configuration</summary>
            <CourseConfigForm config={course.config} />
          </details>
          <h2>Course enrollments</h2>
          <p>
            Showing up to 100 recent course enrollments. These accounts receive
            no internship or staff permissions.
          </p>
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th>Certificate name</th>
                  <th>Enrollment reference</th>
                  <th>Name confirmed</th>
                </tr>
              </thead>
              <tbody>
                {learners?.data?.map((e) => (
                  <tr key={e.id}>
                    <td>{e.certificate_name ?? "Awaiting confirmation"}</td>
                    <td>{e.id}</td>
                    <td>{e.name_confirmed_at ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2 className="course-admin-heading">
            Certificate and practical reviews
          </h2>
          <p>
            Showing up to 100 latest submissions. Approval contributes to
            persisted course progress.
          </p>
          <div className="course-milestone-grid">
            {submissions?.data?.map((row) => (
              <Card className="course-panel" key={row.id}>
                <h3>{row.slot.replaceAll("_", " ")}</h3>
                <p>
                  {learners?.data?.find((e) => e.id === row.enrollment_id)
                    ?.certificate_name ?? row.enrollment_id}
                </p>
                <span className="course-status">{reviewLabel[row.status]}</span>
                <Link
                  className="course-file-link"
                  href={`/courses/evidence/${row.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Download private PDF ↗
                </Link>
                {row.feedback && <p>{row.feedback}</p>}
                {row.status === "pending_review" && (
                  <EvidenceReview evidence={row as Evidence} />
                )}
              </Card>
            ))}
          </div>
          {!submissions?.data?.length && <p>No course submissions yet.</p>}
        </>
      )}
    </AdminShell>
  );
}
