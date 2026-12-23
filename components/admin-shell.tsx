import Link from "next/link";
import { Brand } from "@/components/site-shell";
import { ThemeSwitch } from "@/components/site-nav";
import { adminViews, type AdminView } from "@/lib/admin";
import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
export function AdminShell({
  view,
  email,
  children,
  courseOnly = false,
}: {
  view: AdminView | "courses";
  email: string;
  children: React.ReactNode;
  courseOnly?: boolean;
}) {
  const links = courseOnly
    ? [
        <Link key="review" href="/staff/review">
          Reviewer workspace
        </Link>,
      ]
    : Object.entries(adminViews).map(([id, title]) => (
        <Link
          key={id}
          href={"/admin?view=" + id}
          aria-current={id === view ? "page" : undefined}
        >
          {title}
        </Link>
      ));
  return (
    <div className="academy-admin">
      <aside className="academy-admin-sidebar">
        <Link href="/" className="academy-admin-label">
          SKILL SET GO / STAFF
        </Link>
        <nav aria-label="Admin sections">
          {links}
          <Link href="/admin/internships">Internship operations</Link>
          <Link
            href="/admin/courses"
            aria-current={view === "courses" ? "page" : undefined}
          >
            Course management
          </Link>
          <Link href="/admin/courses/exam">Assessment operations</Link>
          <Link href="/admin/courses/store">Store fulfillment</Link>
        </nav>
      </aside>
      <div className="academy-admin-main">
        <header className="academy-admin-header">
          <div className="academy-admin-brand">
            <Brand />
            <strong>Academy administration</strong>
          </div>
          <div className="academy-admin-account">
            <ThemeSwitch />
            <span>{email}</span>
            <form action={signOut}>
              <Button variant="outline">Sign out</Button>
            </form>
          </div>
        </header>
        <details className="academy-admin-mobile">
          <summary>Administration sections</summary>
          <nav aria-label="Mobile admin sections">
            {links}
            <Link href="/admin/internships">Internship operations</Link>
            <Link
              href="/admin/courses"
              aria-current={view === "courses" ? "page" : undefined}
            >
              Course management
            </Link>
            <Link href="/admin/courses/exam">Assessment operations</Link>
            <Link href="/admin/courses/store">Store fulfillment</Link>
          </nav>
        </details>
        <div className="academy-admin-content">{children}</div>
      </div>
    </div>
  );
}
