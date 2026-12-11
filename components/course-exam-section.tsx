import { Card } from "@/components/ui/card";
import { CourseExam } from "@/components/course-exam";
import { getExamState } from "@/lib/exam-server";
import type { Evidence } from "@/lib/course-model";
export async function CourseExamSection({
  approvals,
}: {
  approvals: Evidence[];
}) {
  const state = await getExamState();
  return state ? (
    <CourseExam initial={state} approvals={approvals} />
  ) : (
    <Card className="course-panel">
      <h2>Assessment unavailable</h2>
      <p>
        The assessment release is not configured in this environment, or your
        session needs to be refreshed. Your saved coursework remains intact.
      </p>
    </Card>
  );
}
