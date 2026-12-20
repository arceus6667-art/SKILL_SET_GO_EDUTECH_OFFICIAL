import { createRoot } from "react-dom/client";
import { CourseAcademicProvider, CourseResultSummary, CourseLeaderboard } from "../../components/course-academic-status";
import { CourseCertificate } from "../../components/course-certificate";
import { ExamGradeForm } from "../../components/exam-staff-forms";
import type { AcademicStatus } from "../../lib/course-academic";
declare global { interface Window { ACADEMIC_FIXTURE: { initial: AcademicStatus; attemptId: string; gradedAt: string } } }
const data = window.ACADEMIC_FIXTURE;
createRoot(document.getElementById("root")!).render(<CourseAcademicProvider initial={data.initial}>
  <section aria-label="Test staff review"><h2>Fictional staff workspace</h2><ExamGradeForm id={data.attemptId} incomplete mcqMarks={54} correction gradedAt={data.gradedAt} /></section>
  <section aria-label="Test learner portal"><h2>Fictional student Home</h2><CourseResultSummary /><CourseCertificate /><CourseLeaderboard /></section>
</CourseAcademicProvider>);
