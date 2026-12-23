import { sessionDb } from "@/lib/supabase/server";
import { InternshipPdfReader } from "@/components/internship-pdf-reader";
export const dynamic = "force-dynamic";
export default async function ReadResource({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ enrollment?: string }>;
}) {
  const { id } = await params,
    { enrollment } = await searchParams,
    db = await sessionDb();
  if (!db) return <p>Sign in to read this resource.</p>;
  const result = await db.rpc("ssg_handbook_read", {
    p_id: id,
    p_enrollment: enrollment ?? null,
  });
  if (result.error || result.data?.status !== "ok")
    return (
      <p>
        This resource is unavailable for your account. Return to your authorized
        internship workspace.
      </p>
    );
  return (
    <InternshipPdfReader
      title={result.data.title}
      url={
        "/student/resource/" +
        id +
        "?enrollment=" +
        encodeURIComponent(enrollment ?? "")
      }
    />
  );
}
