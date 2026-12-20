export const examBrief =
  "Build a fresh Employee Attendance Dashboard using the approved classroom workbook. Relate Departments[DepartmentID] to Employees[DepartmentID], then Employees[EmployeeID] to Attendance[EmployeeID]. Calculate weighted attendance with DIVIDE(SUM(Attendance[DaysPresent]), SUM(Attendance[WorkingDays])). Include a chronological Attendance[Month] trend, a Departments[DepartmentName] comparison, at least one working slicer and one written observation. Submit a separate standard .pbix inside this assessment session.";
export type ExamQuestion = {
  position: number;
  prompt: string;
  choices: string[];
};
export type SavedAnswer = {
  position: number;
  answer: number;
  revision: number;
};
export type ExamAttempt = {
  id: string;
  attempt_no: number;
  started_at: string;
  deadline: string;
  status: "in_progress" | "under_review" | "finalized";
  submitted_at: string | null;
  timed_out: boolean;
  observation: string;
  observation_revision: number;
  operation_uploaded: boolean;
  operation_verified: boolean;
  operation_incomplete: boolean;
  operation_file_name: string | null;
  answers: SavedAnswer[];
  questions: ExamQuestion[];
};
export type ExamSchedule = {
  id: string;
  title: string;
  opens_at: string;
  last_start_at: string;
  published?: boolean;
};
export type ExamState = {
  server_now: string;
  ready: boolean;
  readiness?: {
    approved_slots: string[];
    name_confirmed: boolean;
    dataset_available: boolean;
    question_bank_ready: boolean;
  };
  enrollment_id: string;
  retake_authorized: boolean;
  schedules: ExamSchedule[];
  attempt?: ExamAttempt;
  result?: {
    mcq_marks: number;
    operation_marks: number;
    total_marks: number;
    passed: boolean;
    feedback: string;
    graded_at: string;
    rubric: Record<string, number>;
  };
};
export function indiaTime(value: string) {
  if (value === "infinity") return "No closing date";
  return (
    new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(value)) + " IST"
  );
}
export function examWindowOpen(schedules: ExamSchedule[], now: number) {
  return schedules.some((s) =>
    Date.parse(s.opens_at) <= now &&
    (s.last_start_at === "infinity" || Date.parse(s.last_start_at) >= now),
  );
}
export function indiaInput(value: string) {
  const d = new Date(value);
  return new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 16);
}
export function indiaSchedule(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
  )
    return null;
  const d = new Date(value + "+05:30");
  return Number.isFinite(d.getTime()) && indiaInput(d.toISOString()) === value
    ? d.toISOString()
    : null;
}
export function remainingSeconds(
  deadline: string,
  serverTime: number,
  elapsedMilliseconds: number,
) {
  return Math.max(
    0,
    Math.ceil((Date.parse(deadline) - serverTime - elapsedMilliseconds) / 1000),
  );
}
