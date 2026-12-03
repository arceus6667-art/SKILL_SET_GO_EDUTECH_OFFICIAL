import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { MfaForm, StaffAuthenticatorSetup } from "@/components/auth/forms";
import { ContentPage } from "@/components/content-page";
import { sessionDb } from "@/lib/supabase/server";

export default async function MfaPage() {
  const access = await accountAccess();
  if (access.status !== "mfa") redirect("/staff/login");
  const result = await (await sessionDb())?.auth.mfa.listFactors();
  const needsSetup = result?.data && !result.data.all.some((factor) => factor.status === "verified");
  return <ContentPage title={needsSetup ? "Set up your staff authenticator" : "Verify your staff account"}>
    {needsSetup ? <StaffAuthenticatorSetup /> : <MfaForm />}
  </ContentPage>;
}
