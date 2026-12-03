export const modules = [
  ["overview", "Overview"], ["students-records", "Students & Records"], ["enrollment", "Enrollment"],
  ["batches", "Batches"], ["weekly-tracking", "Weekly Tracking"], ["candidates", "Candidates"], ["applications", "Applications"],
  ["tasks", "Tasks"], ["resources", "Resources"], ["submissions", "Submissions"], ["documents", "Documents"],
  ["payments", "Payments"], ["community-management", "Community Management"], ["notifications", "Notifications"], ["support", "Support"],
  ["email-automation", "Email & Automation"], ["website-management", "Website Management"], ["settings", "Settings"],
] as const;
export type Section = typeof modules[number][0];
export const adminHref = (section: Section) => section === "overview" ? "/admin" : "/admin/" + section;

export function canRead(role: string, section: Section) {
  if (role === "super_admin") return true;
  if (role === "administrator") return section !== "settings";
  if (role === "reviewer") return ["weekly-tracking", "tasks", "resources", "submissions"].includes(section);
  return role === "support_staff" && ["support", "notifications", "community-management"].includes(section);
}
export const weeklyColumns = ["name", "student_id", "email", "phone", "batch", "domain", "week_1", "week_2", "week_3", "week_4", "submitted", "assessed", "payment"];
export const paymentColumns = ["name", "email", "student_id", "batch", "domain", "order_reference", "provider_reference", "amount_minor", "currency", "provider_status", "review_status", "review_notes"];
export const labels: Record<string, string> = {
  student_id: "Student ID", amount_minor: "Amount", provider_status: "Provider status", review_status: "Review status",
  review_notes: "Review notes", linkedin: "LinkedIn", github: "GitHub", order_reference: "Cashfree order",
  submitted: "Submitted weeks", assessed: "Assessed weeks", provider_reference: "Payment reference",
};
export const labelFor = (key: string) => labels[key] ?? (key.charAt(0).toUpperCase() + key.slice(1)).replaceAll("_", " ");
export const currency = (value: number, code = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency: /^[A-Z]{3}$/.test(code) ? code : "INR" }).format(value / 100);
