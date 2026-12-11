import React from "react";
import { createRoot } from "react-dom/client";
import { CourseExam } from "../../components/course-exam";
import type { ExamState } from "../../lib/exam-model";
import type { Evidence } from "../../lib/course-model";
declare global {
  interface Window {
    EXAM_FIXTURE: { state: ExamState; approvals: Evidence[] };
  }
}
createRoot(document.getElementById("root")!).render(
  <CourseExam
    initial={window.EXAM_FIXTURE.state}
    approvals={window.EXAM_FIXTURE.approvals}
  />,
);
