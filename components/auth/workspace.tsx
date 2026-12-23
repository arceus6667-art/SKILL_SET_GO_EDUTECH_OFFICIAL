import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { ContentPage } from "@/components/content-page";

export async function WorkspaceBoundary({
  role,
}: {
  role: "student" | "admin" | "reviewer";
}) {
  const access = await accountAccess();
  if (access.status === "password") redirect("/auth/password");
  if (access.status === "signed-out")
    redirect(role === "student" ? "/login" : "/staff/login");
  if (access.status === "mfa" && role !== "student") redirect("/staff/mfa");
  if (access.status === "new")
    redirect(role === "student" ? "/register" : "/auth/status?state=staff");
  if (access.status === "pending" || access.status === "suspended")
    redirect("/auth/status?state=" + access.status);
  if (access.status !== role)
    return (
      <ContentPage
        title="Workspace access unavailable"
        description="This account does not currently have access to this workspace."
      />
    );
  return (
    <ContentPage
      title="Workspace coming soon"
      description="Your access has been verified. This workspace will be available in a later release."
    >
      <form action={signOut}>
        <Button type="submit" variant="outline">
          Sign out
        </Button>
      </form>
    </ContentPage>
  );
}

export function WorkspaceLoading() {
  return (
    <div className="auth-transit">
      <section className="card auth-transit-card">
        <h1>Loading your workspace...</h1>
        <p role="status">
          <span className="auth-spinner" aria-hidden="true" />
          Checking workspace access.
        </p>
      </section>
    </div>
  );
}
