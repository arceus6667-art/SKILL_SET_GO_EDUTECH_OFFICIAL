import "server-only";
import { sessionDb } from "@/lib/supabase/server";
export type CourseStudent = {
  id: string; user_id: string; name: string; email: string; phone: string | null;
  country: string | null; institution: string | null; degree: string | null;
  specialization: string | null; academic_year: string | null; linkedin: string | null;
  progress: number; completed: boolean; enrollment_status: string;
  created_at: string; registration_completed_at: string | null; name_confirmed_at: string | null;
};
export type CourseStudentDirectory = { metrics: { enrolled: number; completed: number }; total: number; rows: CourseStudent[] };
export async function getAdminCourseStudents({q = "", status = "all", page = 1, summary = false}: {q?:string;status?:string;page?:number;summary?:boolean} = {}): Promise<CourseStudentDirectory | null> {
  const db = await sessionDb();
  if (!db) return null;
  const {data,error} = await db.rpc("ssg_course_student_directory", {p_query:q,p_status:status,p_offset:(page-1)*25,p_limit:25,p_summary:summary});
  return error ? null : data as CourseStudentDirectory;
}
