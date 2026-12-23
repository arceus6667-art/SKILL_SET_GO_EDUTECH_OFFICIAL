import { WorkspaceBoundary } from "@/components/auth/workspace";
import { accountAccess } from "@/lib/auth";
import { internshipAction } from "@/lib/internship-server";
import { InternshipPortal } from "@/components/internship-portal";
import "./internship.css";
export const dynamic = "force-dynamic";
export default async function Student({
  searchParams,
}: {
  searchParams: Promise<{ enrollment?: string }>;
}) {
  if ((await accountAccess()).status !== "student")
    return <WorkspaceBoundary role="student" />;
  const { enrollment } = await searchParams;
  const state = await internshipAction(
    "state",
    enrollment ? { enrollment } : {},
  ).catch(() => null);
  if (!state || state.status !== "ok")
    return (
      <section className="frame section">
        <h1>Your internship workspace could not load</h1>
        <p>
          Your enrollment is preserved. Refresh to retry or contact staff if the
          issue continues.
        </p>
      </section>
    );
  return <InternshipPortal key={state.enrollment.id} initial={state} />;
}
