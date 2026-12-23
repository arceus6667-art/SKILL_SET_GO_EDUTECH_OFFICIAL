import { accountAccess } from "@/lib/auth";
import { WorkspaceBoundary } from "@/components/auth/workspace";
import { AdminShell } from "@/components/admin-shell";
import { InternshipAdmin } from "@/components/internship-admin";
import { internshipAction } from "@/lib/internship-server";
import { sessionDb } from "@/lib/supabase/server";
import "../admin.css";
import "../../student/internship.css";
export const dynamic = "force-dynamic";
export default async function InternshipAdminPage() {
  const access = await accountAccess();
  if (!["admin", "reviewer"].includes(access.status))
    return <WorkspaceBoundary role="admin" />;
  const db = await sessionDb(),
    identity = await db!.auth.getUser();
  let data;
  try {
    data = await internshipAction("staff_state");
  } catch {
    return (
      <section className="frame section">
        <h1>Internship operations unavailable</h1>
        <p>Refresh to retry. Your account is unchanged.</p>
      </section>
    );
  }
  if (data.status !== "ok") return <WorkspaceBoundary role="admin" />;
  return (
    <AdminShell
      view="courses"
      email={identity.data.user?.email ?? "Staff"}
      courseOnly={access.status === "reviewer"}
    >
      <InternshipAdmin initial={data} />
    </AdminShell>
  );
}
