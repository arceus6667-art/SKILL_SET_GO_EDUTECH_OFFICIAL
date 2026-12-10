import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CourseSubmission } from "@/components/course-milestones";
import { practicalTasks } from "@/lib/course-tasks";
import type { SubmissionVersion } from "@/lib/course-tasks";
import type { Evidence } from "@/lib/course-model";
export function CourseAssignments({
  evidence,
  datasetReady,
  versions = [],
}: {
  evidence: Evidence[];
  datasetReady: boolean;
  versions?: SubmissionVersion[];
}) {
  return (
    <Card className="course-panel">
      <h2>Power BI Practical</h2>
      <p>
        9 h 12 min. All three current assignments must be approved to complete
        this 25% milestone. These files are separate from the timed exam
        dashboard.
      </p>
      <div className="course-dataset">
        <h3>Employee Management classroom dataset</h3>
        <p>
          Employees: 196 records. Departments: 8. Performance: 458. Attendance:
          1,679. The classroom copy removes unnecessary personal identifiers
          while retaining the relationship keys and task fields.
        </p>
        {datasetReady ? (
          <Button asChild variant="outline">
            <Link href="/courses/dataset">
              Download approved classroom .xlsx
            </Link>
          </Button>
        ) : (
          <p role="status">
            The classroom copy is awaiting administrator approval. Staff can
            review and release it in Course management.
          </p>
        )}
        <p>Set one-to-many relationships with single-direction filtering:</p>
        <ul className="course-brief-list">
          <li>Departments[DepartmentID] → Employees[DepartmentID]</li>
          <li>Employees[EmployeeID] → Performance[EmployeeID]</li>
          <li>Employees[EmployeeID] → Attendance[EmployeeID]</li>
        </ul>
        <p>
          Use Employees[HireDate] for the hire-date trend. The source
          EmploymentStatus values are Active, Resigned and Terminated.
        </p>
      </div>
      {practicalTasks.map((task, i) => (
        <div className="course-assignment" key={task.slot}>
          <p className="eyebrow">
            Assignment {i + 1} / {task.duration}
          </p>
          <h3>{task.title}</h3>
          <p>{task.brief}</p>
          <details>
            <summary>What the reviewer checks</summary>
            <ul className="course-brief-list">
              {Object.entries(task.checks).map(([key, text]) => (
                <li key={key}>{text}</li>
              ))}
            </ul>
          </details>
          <CourseSubmission
            slot={task.slot}
            evidence={evidence.find((e) => e.slot === task.slot)}
            label={`Assignment ${i + 1} .pbix file`}
            versions={versions}
          />
        </div>
      ))}
    </Card>
  );
}
