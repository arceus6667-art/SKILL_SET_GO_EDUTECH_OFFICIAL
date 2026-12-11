import Link from "next/link";
import { House, ChartNoAxesCombined, ListChecks, ShoppingBag, Settings2 } from "lucide-react";
import { coursePortal } from "@/lib/course-model";
export const courseTabs = [
  { label: "Home", id: "home" },
  { label: "Your Progress", id: "progress" },
  { label: "Tasks", id: "tasks" },
  { label: "Stores", id: "stores" },
  { label: "Settings", id: "settings" },
] as const;
const icons = { home: House, progress: ChartNoAxesCombined, tasks: ListChecks, stores: ShoppingBag, settings: Settings2 };
export function CourseTabs({ active }: { active: string }) {
  return (
    <nav className="course-tabs" aria-label="Course navigation">
      {courseTabs.map((tab) => {
        const Icon = icons[tab.id];
        return (
        <Link
          key={tab.id}
          href={`${coursePortal}?tab=${tab.id}`}
          aria-current={active === tab.id ? "page" : undefined}
        >
          <Icon size={19} aria-hidden="true" />
          <span>{tab.label}</span>
        </Link>
      );})}
    </nav>
  );
}
