import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { AdminShell } from "@/components/admin-shell";
import { StoreStaff } from "@/components/store-staff";
import type { StorePurchase } from "@/lib/store-model";
import { indiaInput } from "@/lib/exam-model";
import "../../admin.css";
import "../../../courses/course.css";
export const dynamic = "force-dynamic";
export default async function StoreAdmin() {
  const access = (await accountAccess()).status;
  if (access === "mfa") redirect("/staff/mfa");
  if (!["admin", "reviewer"].includes(access)) redirect("/staff/login");
  const db = await sessionDb();
  if (!db) redirect("/staff/login");
  const [user, queue, settings] = await Promise.all([
    db.auth.getUser(),
    db.rpc("ssg_course_store", { p_action: "queue", p_data: {} }),
    db.rpc("ssg_course_store", { p_action: "settings", p_data: {} }),
  ]);
  return (
    <AdminShell
      view="courses"
      email={user.data.user?.email ?? ""}
      courseOnly={access === "reviewer"}
    >
      <p className="eyebrow">Course operations</p>
      <h1>Store fulfillment</h1>
      {queue.error ? (
        <p>
          Store queue could not be loaded. Check the store migration before
          release.
        </p>
      ) : (
        <StoreStaff
          purchases={(queue.data ?? []) as StorePurchase[]}
          isAdmin={access === "admin"}
          opensAt={
            settings.data?.internship_opens_at
              ? indiaInput(settings.data.internship_opens_at)
              : "2026-12-20T00:00"
          }
        />
      )}
    </AdminShell>
  );
}
