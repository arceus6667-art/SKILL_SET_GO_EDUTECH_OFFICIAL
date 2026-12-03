import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./admin.css";
import "./academic.css";

export const metadata: Metadata = { title: "Academy Administration", robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="admin-route">{children}</div>;
}
