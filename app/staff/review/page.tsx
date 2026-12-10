import { WorkspaceBoundary } from "@/components/auth/workspace";
import { accountAccess } from "@/lib/auth";
import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Reviewer() {
  const access = await accountAccess();
  if (["reviewer", "admin"].includes(access.status)) redirect("/admin/courses");
  return <WorkspaceBoundary role="reviewer" />;
}
