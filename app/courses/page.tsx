import type { Metadata } from "next";
import { CourseEntry } from "@/components/course-entry";
import "./course.css";
export const metadata: Metadata = {
  title: "Power BI Applied Analytics Courses",
  alternates: { canonical: "/courses" },
};
export const dynamic = "force-dynamic";
export default function Courses() {
  return <CourseEntry />;
}
