import { redirect } from "next/navigation";
import { sessionDb } from "@/lib/supabase/server";
import { ContentPage } from "@/components/content-page";
import { RecoveryForm } from "@/components/auth/forms";
import { signOut } from "@/app/login/actions";
export const dynamic = "force-dynamic";
export default async function PasswordSetup() {
  const db = await sessionDb();
  const identity = await db?.auth.getUser();
  if (!identity?.data.user?.email_confirmed_at) redirect("/login");
  return (
    <ContentPage
      label="Your account"
      title="Choose your password"
      description="Set your own password before entering the portal. Use at least 12 characters and confirm it below."
    >
      <RecoveryForm reset signedIn />
      <form action={signOut}>
        <button className="button button-outline">Sign out</button>
      </form>
    </ContentPage>
  );
}
