"use client";
import Link from "next/link";
import { courseTabs } from "@/lib/course-navigation";
import { useCourseWorkspace } from "@/components/course-workspace";
export { courseTabs } from "@/lib/course-navigation";
import { House, ChartNoAxesCombined, ListChecks, ShoppingBag, Settings2 } from "lucide-react";
import { coursePortal } from "@/lib/course-model";
const icons = { home: House, progress: ChartNoAxesCombined, tasks: ListChecks, stores: ShoppingBag, settings: Settings2 };
export function CourseTabs({ active }: { active: string }) {
  const workspace = useCourseWorkspace();
  return (
    <nav className="course-tabs" aria-label="Course navigation">
      {courseTabs.map((tab) => {
        const Icon = icons[tab.id];
        return (
        <Link
          key={tab.id}
          href={`${coursePortal}?tab=${tab.id}`}
          prefetch={false}
          aria-current={(workspace?.active ?? active) === tab.id ? "page" : undefined}
        >
          <Icon size={19} aria-hidden="true" />
          <span>{tab.label}</span>
        </Link>
      );})}
    </nav>
  );
}
