export const practicalTasks = [
  {
    slot: "practical_1",
    title: "DAX queries and measures",
    duration: "2 h 30 min",
    brief:
      "Use Employees[EmployeeID] and Employees[EmploymentStatus] to calculate total, active and exited headcount. Active means Active; exited includes Resigned and Terminated. Submit a .pbix, paste an EVALUATE query that returns all three results, and explain how you checked the numbers.",
    checks: {
      employee_key: "Uses Employees[EmployeeID] for headcount",
      status_logic: "Active, Resigned and Terminated are handled correctly",
      measures: "Total, active and exited headcount measures are correct",
      evaluate: "An EVALUATE query returns the three results",
      validation: "The checking note reconciles the results",
      pbix: "The submitted .pbix opens and contains the work",
    },
  },
  {
    slot: "practical_2",
    title: "Customizable KPI cards",
    duration: "2 h 30 min",
    brief:
      "Reuse your first assignment’s measures to build Total Employees, Active Employees and Exited Employees cards. Include descriptive labels, consistent formatting, at least one conditional format or rule, and a DepartmentName or WorkMode slicer that updates the cards. Submit a separate .pbix.",
    checks: {
      cards: "All three headcount KPI cards use the measures",
      labels: "Labels describe each metric",
      formatting: "Number and visual formatting are consistent",
      conditional: "At least one conditional format or rule works",
      slicer: "DepartmentName or WorkMode slicer updates the cards",
    },
  },
  {
    slot: "practical_3",
    title: "Completed Power BI dashboard",
    duration: "4 h 12 min",
    brief:
      "Submit a separate .pbix with a finished Workforce Overview report page. Include the KPI cards, a department headcount chart, a breakdown by WorkMode or EmploymentType, a hire-date trend, and a working slicer. Write two findings from your report.",
    checks: {
      page: "A finished Workforce Overview report page is present",
      kpis: "The headcount KPI cards are correct",
      department: "Department headcount chart is correct",
      breakdown: "WorkMode or EmploymentType breakdown is present",
      hire_trend: "HireDate trend is meaningful and correct",
      slicer: "A functional slicer updates the report",
      findings: "Two findings are supported by the report",
    },
  },
] as const;
export function taskChecks(
  slot: string,
  hasVerification = false,
): Record<string, string> {
  if (slot.startsWith("external_"))
    return {
      name: "Certificate learner name matches the official course name",
      title: "Certificate course title matches the expected course",
      issuer: "Certificate is from the expected issuer",
      ...(hasVerification
        ? { verification: "Issuer verification URL or certificate ID checked" }
        : {}),
    };
  return practicalTasks.find((t) => t.slot === slot)?.checks ?? {};
}
export const submissionSlots = [
  "external_1",
  "external_2",
  "practical_1",
  "practical_2",
  "practical_3",
];
export function validIssuerUrl(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      value.length <= 1500
    );
  } catch {
    return false;
  }
}
export type SubmissionVersion = {
  id: string;
  enrollment_id: string;
  slot: string;
  version: number;
  file_name: string;
  object_path: string;
  mime_type: string;
  byte_size: number;
  submitted_at: string;
  issuer_url: string | null;
  certificate_id: string | null;
  dax_query: string | null;
  validation_note: string | null;
  findings: string | null;
};
export type CourseReview = {
  id: string;
  submission_id: string;
  decision: string;
  feedback: string;
  admin_note: string;
  checklist: Record<string, boolean>;
  reviewer_id: string | null;
  approval_method?: "manual" | "automatic" | "bulk_policy";
  decided_at: string;
};
