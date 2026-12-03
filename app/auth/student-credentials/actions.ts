"use server";

import { accountAccess } from "@/lib/auth";
import { gateway, sessionDb } from "@/lib/supabase/server";

export async function setStudentPassword(_: string, form: FormData) {
  const db = await sessionDb(true);
  if (!db || (await accountAccess()).status !== "student") return "Sign in with your approved student Google account.";
  if ((await gateway("auth")).status !== "ok") return "Wait a minute and try again.";
  const password = String(form.get("password") ?? "");
  if (password.length < 12 || password.length > 128 || password !== form.get("confirm")) {
    return "Enter the same password twice using 12–128 characters.";
  }
  const [assurance, claim] = await Promise.all([db.auth.mfa.getAuthenticatorAssuranceLevel(), db.rpc("ssg_claim_google_enrollment")]);
  const freshOAuth = assurance.data?.currentAuthenticationMethods.some(method =>
    typeof method !== "string" && method.method === "oauth" && Date.now() / 1000 - method.timestamp < 900);
  if (!freshOAuth || claim.error || claim.data?.status !== "ok" || claim.data?.needs_password !== true) {
    return "Sign out and sign in with Google again to set your first password.";
  }
  const result = await db.auth.updateUser({ password });
  if (result.error) return "Could not save that password. Check the password requirements and try again.";
  await db.auth.signOut({ scope: "local" });
  return "Password saved. Sign in with your User ID and new password.";
}
