import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./student.css";
import "./learning.css";
import "./services.css";

export const metadata: Metadata = { title: "Student Workspace", robots: { index: false, follow: false } };

export default function StudentLayout({ children }: { children: ReactNode }) {
  return <div className="student-route">{children}</div>;
}
