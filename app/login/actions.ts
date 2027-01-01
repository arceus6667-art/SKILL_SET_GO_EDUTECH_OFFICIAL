"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  accountAccess,
  authCookie,
  emailPattern,
  flowCookie,
  recoveryCookie,
  studentIdPattern,
} from "@/lib/auth";
import { siteUrl } from "@/lib/site-config";
import { gateway, sessionDb } from "@/lib/supabase/server";
import { courseReturn, courseReturnCookie } from "@/lib/course-model";

export type AuthState = { message: string; ok?: boolean };
const genericFailure =
  "We couldn't sign you in. Check your details and try again.";
const genericEmail =
  "If the account is eligible, an email will arrive shortly. Check your inbox and spam folder.";

export async function signIn(
  mode: "google" | "password" | "magic" | "recovery",
  staff: boolean,
  _previous: AuthState,
  form: FormData,
): Promise<AuthState> {
  const db = await sessionDb(true);
  if (!db) return { message: "Sign-in is temporarily unavailable." };
  const limited = await gateway(mode === "google" ? "auth_oauth" : "auth");
  if (limited.status !== "ok")
    return {
      message:
        limited.status === "limited"
          ? "Too many attempts. Please wait a minute and retry."
          : "Sign-in is temporarily unavailable.",
    };
  const jar = await cookies();
  const callback = new URL(
    mode === "recovery" ? "/auth/recovery" : "/auth/callback",
    siteUrl,
  ).href;
  jar.set(flowCookie, staff ? "staff" : "student", authCookie);
  jar.delete(courseReturnCookie);
  const returnTo = courseReturn(form.get("returnTo"));
  if (mode === "google" && !staff && returnTo)
    jar.set(courseReturnCookie, returnTo, authCookie);

  if (mode === "google") {
    const { data, error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callback, skipBrowserRedirect: true },
    });
    if (error || !data.url)
      return { message: "Google sign-in is temporarily unavailable." };
    redirect(data.url);
  }

  const identity = String(form.get("identity") ?? "")
    .trim()
    .toLowerCase();
  if (mode === "magic" || mode === "recovery") {
    if (!emailPattern.test(identity) || identity.length > 254)
      return { message: "Enter a valid email address." };
    if (mode === "magic")
      await db.auth.signInWithOtp({
        email: identity,
        options: { shouldCreateUser: false, emailRedirectTo: callback },
      });
    else
      await db.auth.resetPasswordForEmail(identity, { redirectTo: callback });
    return { message: genericEmail, ok: true };
  }

  const password = String(form.get("password") ?? "");
  if (!password || password.length > 128 || identity.length > 254)
    return { message: genericFailure };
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

export async function changePassword(
  _previous: AuthState,
  form: FormData,
): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (
    password.length < 12 ||
    password.length > 128 ||
    password !== form.get("confirm")
  )
    return {
      message: "Use 12–128 characters and enter the same password twice.",
    };
  const db = await sessionDb(true);
  const jar = await cookies();
  const user = await db?.auth.getUser();
  if (
    !db ||
    !user?.data.user ||
    jar.get(recoveryCookie)?.value !== user.data.user.id
  )
    return { message: "Request a fresh recovery link to continue." };
  const { error } = await db.auth.updateUser({ password });
  if (error)
    return {
      message:
        "The password could not be changed. Request a fresh link and try again.",
    };
  jar.delete(recoveryCookie);
  await db.auth.signOut({ scope: "local" });
  redirect("/login?updated=1");
}

export async function staffMfa(
  _previous: AuthState,
  form: FormData,
): Promise<AuthState> {
  const db = await sessionDb(true);
  if (!db) return { message: "Staff verification is temporarily unavailable." };
  const access = await accountAccess(true);
  if (access.status !== "mfa")
    return { message: "Staff verification is unavailable for this account." };
  if ((await gateway("auth")).status !== "ok")
    return { message: "Too many attempts. Try again in a minute." };
  const code = String(form.get("code") ?? "");
  if (!/^\d{6}$/.test(code))
    return { message: "Enter the six-digit authenticator code." };
  const factors = await db.auth.mfa.listFactors();
  const factor = factors.data?.totp.find((item) => item.status === "verified");
  if (!factor)
    return {
      message:
        "No verified authenticator is enrolled. Contact the platform owner to set up staff MFA.",
    };
  const verified = await db.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code,
  });
  if (verified.error)
    return { message: "That code could not be verified. Try a fresh code." };
  redirect("/auth/callback");
}

export async function signOut() {
  const db = await sessionDb(true);
  await db?.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function setStudentPassword(
  _previous: AuthState,
  form: FormData,
): Promise<AuthState> {
  const password = String(form.get("password") ?? "");
  if (
    password.length < 12 ||
    password.length > 128 ||
    password !== form.get("confirm")
  )
    return {
      message: "Use 12–128 characters and enter the same password twice.",
    };
  const db = await sessionDb(true);
  const user = await db?.auth.getUser();
  if (!db || !user?.data.user?.email_confirmed_at)
    return { message: "Sign in again to change your password." };
  const profile = await db
    .from("profiles")
    .select("must_change_password")
    .eq("id", user.data.user.id)
    .maybeSingle();
  if (profile.data?.must_change_password) {
    const resumed = await db.rpc("ssg_password_change_complete");
    if (!resumed.error && resumed.data?.status === "ok") {
      revalidatePath("/", "layout");
      redirect("/auth/callback");
    }
  }
  const changed = await db.auth.updateUser({ password });
  if (changed.error)
    return {
      message:
        "The password could not be saved. Choose a different password and retry.",
    };
  const completed = await db.rpc("ssg_password_change_complete");
  if (completed.error || completed.data?.status !== "ok")
    return {
      message:
        "Your password was updated, but account setup could not finish. Retry saving to continue.",
    };
  revalidatePath("/", "layout");
  redirect("/auth/callback");
}
