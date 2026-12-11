export const courseTabs = [
  { label: "Home", id: "home" },
  { label: "Your Progress", id: "progress" },
  { label: "Tasks", id: "tasks" },
  { label: "Stores", id: "stores" },
  { label: "Settings", id: "settings" },
] as const;
export type CourseTab = (typeof courseTabs)[number]["id"];
export function courseTab(value: string | null | undefined): CourseTab {
  const aliases: Record<string, CourseTab> = { overview: "progress", assignments: "tasks", exam: "tasks", certificate: "home", profile: "settings" };
  return courseTabs.find(tab => tab.id === (aliases[value ?? ""] ?? value))?.id ?? "home";
}
