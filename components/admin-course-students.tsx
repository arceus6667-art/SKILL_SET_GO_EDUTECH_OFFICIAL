import Link from "next/link";
import { getAdminCourseStudents } from "@/lib/admin-course-students";
import { CourseStudentMetrics, CourseStudentTable } from "@/components/admin-course-student-table";
import { Button } from "@/components/ui/button";
export async function AdminCourseSummary() {
  const data = await getAdminCourseStudents({summary:true});
  return data ? <CourseStudentMetrics metrics={data.metrics}/> : <p role="alert">Course student counts could not be loaded. Please refresh.</p>;
}
export async function AdminCourseStudents({query}: {query:{student_q?:string;student_status?:string;students_page?:string}}) {
  const q=(query.student_q ?? "").trim().slice(0,120);
  const status=["completed","in_progress","registration_pending"].includes(query.student_status ?? "") ? query.student_status! : "all";
  const page=Math.max(1,Math.min(40001,parseInt(query.students_page ?? "1",10)||1));
  const data=await getAdminCourseStudents({q,status,page});
  const href=(next:number)=>`/admin/courses?${new URLSearchParams({student_q:q,student_status:status,students_page:String(next)})}#course-students`;
  return <section className="academy-admin-panel course-student-directory" id="course-students">
    <h2>Enrolled course students</h2><p>Power BI Applied Analytics · Includes learners who have not uploaded submissions or completed registration.</p>
    {!data ? <p role="alert">Student details could not be loaded. Refresh to retry.</p> : <>
      <CourseStudentMetrics metrics={data.metrics}/>
      <form className="academy-admin-filters" action="/admin/courses#course-students">
        <label>Search students<input name="student_q" defaultValue={q} maxLength={120} placeholder="Name, email, country, institution…"/></label>
        <label>Course status<select name="student_status" defaultValue={status}><option value="all">All students</option><option value="registration_pending">Needs registration details</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></label>
        <Button variant="outline">Find students</Button><Link className="academy-clear" href="/admin/courses#course-students">Reset</Link>
      </form>
      <p>{data.total} matching students · Page {page} · 25 per page. Counts above cover the entire course, independently of these filters.</p>
      {data.rows.length ? <CourseStudentTable rows={data.rows}/> : <p>No students match these filters.</p>}
      <nav className="admin-pagination" aria-label="Course students pages">{page>1 && <Link href={href(page-1)}>← Previous</Link>}{data.total>page*25 && <Link href={href(page+1)}>Next →</Link>}</nav>
    </>}
  </section>;
}
