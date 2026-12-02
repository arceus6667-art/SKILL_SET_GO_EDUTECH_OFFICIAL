import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { MfaForm } from "@/components/auth/forms";
import { ContentPage } from "@/components/content-page";

export default async function MfaPage() {
  const access = await accountAccess();
  if (access.status !== "mfa") redirect("/staff/login");
  return <ContentPage title="Verify your staff account" description="Enter a current code from your enrolled authenticator app."><MfaForm /></ContentPage>;
}
