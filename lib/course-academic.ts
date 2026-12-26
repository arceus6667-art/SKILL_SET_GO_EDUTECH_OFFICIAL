export type AcademicStatus = {
  submissions?: {
    id: string;
    slot: string;
    status: string;
    version: string;
    approval_method: string;
  }[];
  exam: {
    status: string;
    mcq_marks: number | null;
    operation_marks: number | null;
    total_marks: number | null;
    feedback: string | null;
    dashboard_missing: boolean;
  } | null;
  credential: {
    status: string;
    certificate_name: string;
    document_number: string;
    issued_at: string;
    verification_token: string;
  } | null;
  leaderboard: { name: string; marks: number }[];
};
export function academicRevision(status: AcademicStatus | null) {
  return JSON.stringify([
    status?.exam,
    status?.credential,
    status?.submissions,
  ]);
}
