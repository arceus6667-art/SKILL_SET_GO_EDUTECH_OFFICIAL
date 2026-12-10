import Link from "next/link";
import { coursePortal } from "@/lib/course-model";
export const courseTabs = [
  { label: "Home", id: "home" },
  { label: "Your Progress", id: "progress" },
  { label: "Tasks", id: "tasks" },
  { label: "Stores", id: "stores" },
  { label: "Settings", id: "settings" },
] as const;
export function CourseTabs({ active }: { active: string }) {
  return (
    <nav className="course-tabs" aria-label="Course navigation">
      {courseTabs.map((tab) => (
        <Link
          key={tab.id}
          href={`${coursePortal}?tab=${tab.id}`}
          aria-current={active === tab.id ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
