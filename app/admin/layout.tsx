import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Menu } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { AdminNav } from "@/components/admin/navigation";
import { ThemeSwitch } from "@/components/site-nav";
import { RefreshWorkspace } from "@/components/student/controls";
import { Button } from "@/components/ui/button";
import { requireAdminPage } from "@/lib/admin/data";
import { academicRead } from "@/lib/admin/academic";
import { canRead, modules } from "@/lib/admin/modules";
import "./admin.css";
import "./academic.css";

export const metadata: Metadata = { title: "Academy Administration", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const access = await requireAdminPage();
  if (access.status !== "admin") {
    return <div className="admin-route"><div className="admin-access"><h1>Administration is temporarily unavailable</h1><RefreshWorkspace /></div></div>;
  }
  const links = modules.filter(([slug]) => canRead(access.staffRole, slug));
  const support = canRead(access.staffRole, "support") ? await academicRead("support", {}, undefined, 0, 1) : null;
  const unread = Number(support?.pending ?? 0);
  return <div className="admin-route">
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Link href="/admin" className="admin-brand"><Image src="/logo.webp" alt="" height={45} width={45} />
          <span>Skill Set Go <small>Edutech</small></span>
        </Link>
        <AdminNav links={links} unread={unread} />
      </aside>
      <div className="admin-main">
        <header className="admin-header">
          <details className="admin-mobile-menu">
            <summary aria-label="Administration modules"><Menu size={20} /></summary>
            <AdminNav links={links} unread={unread} />
          </details>
          <strong>Academy Administration</strong>
          <div className="admin-account">
            <ThemeSwitch /><span title={access.email}>{access.email}</span>
            <form action={signOut}><Button size="sm" variant="outline">Sign Out</Button></form>
          </div>
        </header>
        {children}
      </div>
    </div>
  </div>;
}
