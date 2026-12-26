import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Circle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EvidenceUpload } from "@/components/course-forms";
import type { SubmissionVersion } from "@/lib/course-tasks";
import {
  coursePortal,
  courseProgress,
  reviewLabel,
  type Evidence,
  type CourseConfig,
  type ExamRecord,
} from "@/lib/course-model";

export function CourseSubmission({
  evidence,
  slot,
  label,
  versions = [],
}: {
  evidence?: Evidence;
  slot: string;
  label: string;
  versions?: SubmissionVersion[];
}) {
  return (
    <div className="course-submission">
      <span className="course-status" data-status={evidence?.status}>
        {evidence?.status === "approved" &&
        evidence.approval_method &&
        evidence.approval_method !== "manual"
          ? "Submitted · Approved automatically"
          : reviewLabel[evidence?.status ?? "not_started"]}
      </span>
      {evidence?.feedback && (
        <p>
          <strong>
            {evidence.approval_method && evidence.approval_method !== "manual"
              ? "Acceptance policy:"
              : "Staff feedback:"}
          </strong>{" "}
          {evidence.feedback}
        </p>
      )}
      {evidence?.current_version_id &&
        versions.find((v) => v.id === evidence.current_version_id) && (
          <p className="course-version-label">
            Version{" "}
            {
              versions.find((v) => v.id === evidence.current_version_id)
                ?.version
            }{" "}
            · Submitted{" "}
            {new Date(evidence.submitted_at).toLocaleDateString("en-IN")}
          </p>
        )}
      {evidence && (
        <Link
          className="course-file-link"
          href={`/courses/evidence/${evidence.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          View submitted file <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      )}
      {(!evidence || evidence.status === "changes_requested") && (
        <EvidenceUpload slot={slot} label={label} />
      )}
    </div>
  );
}
function MilestoneNumber({
  number,
  complete,
}: {
  number: number;
  complete: boolean;
}) {
  return (
    <div className="course-milestone-heading">
      <span className="course-step">0{number}</span>
      {complete ? (
        <CheckCircle2 aria-label="Milestone complete" />
      ) : (
        <Circle aria-label="Milestone incomplete" />
      )}
    </div>
  );
}
export function CourseMilestones({
  config,
  evidence,
  exam,
  versions = [],
}: {
  config: CourseConfig;
  evidence: Evidence[];
  exam: ExamRecord | null;
  versions?: SubmissionVersion[];
}) {
  const progress = courseProgress(evidence, exam);
  return (
    <div className="course-milestone-grid">
      {config.external_courses.map((item, index) => (
        <Card className="course-milestone" key={item.slot} id={item.slot}>
          <MilestoneNumber
            number={index + 1}
            complete={progress.milestones[index]}
          />
          <p className="eyebrow">
            {item.provider} · {Math.floor(item.minutes / 60)} h{" "}
            {item.minutes % 60} min
          </p>
          <h2>{item.title}</h2>
          <p>
            Complete this course and submit your completion certificate for
            staff approval.
          </p>
          <Button asChild variant="outline">
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              Open on {item.provider}{" "}
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </Button>
          <small>
            Opens a new tab on {item.provider}. Follow the provider’s sign-in
            instructions.
          </small>
          <CourseSubmission
            evidence={evidence.find((e) => e.slot === item.slot)}
            slot={item.slot}
            label="Upload completion certificate"
            versions={versions}
          />
        </Card>
      ))}
      <Card className="course-milestone">
        <MilestoneNumber number={3} complete={progress.milestones[2]} />
        <p className="eyebrow">Skill Set Go Edutech · 9 h 12 min</p>
        <h2>Power BI Practical</h2>
        <p>
          Three assignments, one milestone. All three submissions must be
          approved.
        </p>
        <p>
          {
            evidence.filter(
              (e) => e.slot.startsWith("practical_") && e.status === "approved",
            ).length
          }{" "}
          of 3 practical submissions approved
        </p>
        <Button asChild variant="outline">
          <Link href={`${coursePortal}?tab=tasks`}>View assignments</Link>
        </Button>
      </Card>
      <Card className="course-milestone">
        <MilestoneNumber number={4} complete={progress.milestones[3]} />
        <p className="eyebrow">Skill Set Go Edutech · 2 h</p>
        <h2>Final Examination</h2>
        <p>
          30 questions and one dashboard operation. This milestone completes
          after a recorded pass.
        </p>
        <span className="course-status">
          {reviewLabel[exam?.status ?? "not_available"]}
        </span>
        <Button asChild variant="outline">
          <Link href={`${coursePortal}?tab=tasks#final-exam`}>
            View examination
          </Link>
        </Button>
      </Card>
    </div>
  );
}
