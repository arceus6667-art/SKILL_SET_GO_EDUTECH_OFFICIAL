export const studentTabs = [
  ["today", "Today"], ["schedule", "Schedule"], ["tasks", "Tasks"], ["resources", "Resources"],
  ["certification", "Certification"], ["support", "Support"], ["profile", "Profile"],
] as const;

export type StudentSection = typeof studentTabs[number][0];
export type StudentQuery = { enrollment?: string | string[]; date?: string | string[]; assignment?: string | string[] };
export const uuidPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const firstString = (value?: string | string[]) => typeof value === "string" ? value : undefined;

export function studentHref(tab: StudentSection, enrollment: string, extra?: { date?: string; assignment?: string }) {
  const params = new URLSearchParams({ enrollment });
  if (extra?.date) params.set("date", extra.date);
  if (extra?.assignment) params.set("assignment", extra.assignment);
  return (tab === "today" ? "/student" : "/student/" + tab) + "?" + params.toString();
}
