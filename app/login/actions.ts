"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { accountAccess, authCookie, emailPattern, flowCookie, recoveryCookie, studentIdPattern } from "@/lib/auth";
import { siteUrl } from "@/lib/site-config";
import { gateway, sessionDb } from "@/lib/supabase/server";

export type AuthState = { message: string; ok?: boolean };
const genericFailure = "We couldn't sign you in. Check your details and try again.";

export async function signIn(mode: "google" | "password" | "magic" | "recovery", staff: boolean, _previous: AuthState, form: FormData): Promise<AuthState> {
  const db = await sessionDb(true);
  if (!db) return { message: "Sign-in is temporarily unavailable." };
  const limited = await gateway("auth");
  if (limited.status !== "ok") return { message: limited.status === "limited" ? "Too many attempts. Please wait a minute and retry." : "Sign-in is temporarily unavailable." };
  const jar = await cookies();
  const callback = new URL(mode === "recovery" ? "/auth/recovery" : "/auth/callback", siteUrl).href;
  jar.set(flowCookie, staff ? "staff" : "student", authCookie);

  if (mode === "google") {
    const { data, error } = await db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback, skipBrowserRedirect: true } });
    if (error || !data.url) return { message: "Google sign-in is temporarily unavailable." };
    redirect(data.url);
  }

  const identity = String(form.get("identity") ?? "").trim().toLowerCase();
  if (mode === "magic" || mode === "recovery") {
    return { message: "Email sign-in and recovery are paused. Use Google or your User ID and password." };
  }

  const password = String(form.get("password") ?? "");
  if (!password || password.length > 128 || identity.length > 254) return { message: genericFailure };
  let email = identity;
  if (!emailPattern.test(email)) {
    if (!studentIdPattern.test(identity)) return { message: genericFailure };
    const result = await gateway("lookup_id", { value: identity });
    if (typeof result.email !== "string") return { message: genericFailure };
    email = result.email;
  }
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) return { message: genericFailure };
  redirect("/auth/callback");
}

export type StaffSetupState = AuthState & { factor?: string; setupKey?: string };

export async function setupStaffMfa(previous: StaffSetupState, form: FormData): Promise<StaffSetupState> {
  const db = await sessionDb(true);
  if (!db || (await accountAccess(true)).status !== "mfa") return { message: "Staff verification is unavailable." };
  if ((await gateway("auth")).status !== "ok") return { ...previous, message: "Wait a minute and try again." };
  const [assurance, factors] = await Promise.all([db.auth.mfa.getAuthenticatorAssuranceLevel(), db.auth.mfa.listFactors()]);
  if (assurance.error || factors.error || factors.data.all.some((factor) => factor.status === "verified")) {
    return { message: "Sign in again to use your enrolled authenticator." };
  }
  const freshPassword = assurance.data.currentAuthenticationMethods.some((method) =>
    typeof method !== "string" && method.method === "password" && Date.now() / 1000 - method.timestamp < 900);
  if (!freshPassword) return { message: "Sign in again with your staff ID and password to set up an authenticator." };
  if (!previous.factor || form.get("restart") === "yes") {
    for (const factor of factors.data.all) {
      if (factor.factor_type === "totp" && factor.status === "unverified" && factor.friendly_name === "Skill Set Go Staff") {
        if ((await db.auth.mfa.unenroll({ factorId: factor.id })).error) return { message: "Could not restart authenticator setup." };
      }
    }
    const enrolled = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: "Skill Set Go Staff", issuer: "Skill Set Go Edutech" });
    return enrolled.error ? { message: "Could not begin authenticator setup." }
      : { message: "", factor: enrolled.data.id, setupKey: enrolled.data.totp.secret };
  }
  const code = String(form.get("code") ?? "");
  if (!/^\d{6}$/.test(code)) return { ...previous, message: "Enter the six-digit authenticator code." };
  if (!factors.data.all.some((factor) => factor.factor_type === "totp" && factor.id === previous.factor && factor.status === "unverified")) {
    return { message: "Authenticator setup expired. Start again." };
  }
  const result = await db.auth.mfa.challengeAndVerify({ factorId: previous.factor, code });
  if (result.error) return { ...previous, message: "That code could not be verified. Try a fresh code." };
  redirect("/auth/callback");
}

export async function changePassword(_previous: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (password.length < 12 || password.length > 128 || password !== form.get("confirm")) return { message: "Use 12–128 characters and enter the same password twice." };
  const db = await sessionDb(true);
  const jar = await cookies();
  const user = await db?.auth.getUser();
  if (!db || !user?.data.user || jar.get(recoveryCookie)?.value !== user.data.user.id) return { message: "Request a fresh recovery link to continue." };
  const { error } = await db.auth.updateUser({ password });
  if (error) return { message: "The password could not be changed. Request a fresh link and try again." };
  jar.delete(recoveryCookie);
  await db.auth.signOut({ scope: "local" });
  redirect("/login?updated=1");
}

export async function staffMfa(_previous: AuthState, form: FormData): Promise<AuthState> {
  const db = await sessionDb(true);
  if (!db) return { message: "Staff verification is temporarily unavailable." };
  const access = await accountAccess(true);
  if (access.status !== "mfa") return { message: "Staff verification is unavailable for this account." };
  if ((await gateway("auth")).status !== "ok") return { message: "Too many attempts. Try again in a minute." };
  const code = String(form.get("code") ?? "");
  if (!/^\d{6}$/.test(code)) return { message: "Enter the six-digit authenticator code." };
  const factors = await db.auth.mfa.listFactors();
  const factor = factors.data?.totp.find((item) => item.status === "verified");
  if (!factor) return { message: "No verified authenticator is enrolled. Contact the platform owner to set up staff MFA." };
  const verified = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (verified.error) return { message: "That code could not be verified. Try a fresh code." };
  redirect("/auth/callback");
}

export async function signOut() {
  const db = await sessionDb(true);
  await db?.auth.signOut({ scope: "local" });
  redirect("/login");
}
