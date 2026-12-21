import Link from "next/link";
import type { CourseStudent, CourseStudentDirectory } from "@/lib/admin-course-students";
export function CourseStudentMetrics({metrics}: {metrics:CourseStudentDirectory["metrics"]}) {
  return <section className="course-student-metrics" aria-label="Power BI course students">
    <Link href="/admin/courses#course-students"><span>Power BI · Enrolled students</span><strong>{metrics.enrolled.toLocaleString("en-IN")}</strong></Link>
    <Link href="/admin/courses?student_status=completed#course-students"><span>Power BI · Students completed</span><strong>{metrics.completed.toLocaleString("en-IN")}</strong><small>All four academic milestones complete</small></Link>
  </section>;
}
const columns = [
  ["name","Student name"],["email","Google email"],["phone","Phone"],["country","Country"],
  ["institution","College / institution"],["degree","Degree"],["specialization","Specialization"],
  ["academic_year","Academic year"],["linkedin","LinkedIn"],["progress","Progress"],
  ["registration_completed_at","Registration"],["enrollment_status","Enrollment status"],["created_at","Enrolled on"],
] as const;
function value(row:CourseStudent,key:(typeof columns)[number][0]) {
  if (key === "progress") return row.completed ? "Completed · 100%" : `${row.progress}%`;
  if (key === "registration_completed_at") return row.registration_completed_at ? "Complete" : "Student must complete details";
  if (key === "enrollment_status") return row.enrollment_status === "active" ? "Approved" : row.enrollment_status;
  if (key === "created_at") return new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}).format(new Date(row.created_at));
  if (key === "linkedin" && row.linkedin && /^https:\/\/(www\.)?linkedin\.com\/in\//.test(row.linkedin)) return <a href={row.linkedin} target="_blank" rel="noopener noreferrer">{row.linkedin}</a>;
  return row[key] || "—";
}
export function CourseStudentTable({rows}: {rows:CourseStudent[]}) {
  return <div className="admin-table course-student-table"><table>
    <caption>Course enrollments and registration details</caption>
    <thead><tr>{columns.map(([key,label])=><th scope="col" key={key}>{label}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}>{columns.map(([key,label])=><td key={key} data-label={label}>{value(row,key)}</td>)}</tr>)}</tbody>
  </table></div>;
}
