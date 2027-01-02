"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useActionState, useState } from "react";
import {
  changePassword,
  setStudentPassword,
  signIn,
  staffMfa,
  type AuthState,
} from "@/app/login/actions";
import { Button } from "@/components/ui/button";

const initial: AuthState = { message: "" };

function Feedback({ state }: { state: AuthState }) {
  return state.message ? (
    <p role={state.ok ? "status" : "alert"} className="auth-feedback">
      {state.message}
    </p>
  ) : null;
}

export function SignInForms({
  staff,
  updated = false,
  enabled,
}: {
  staff: boolean;
  updated?: boolean;
  enabled: boolean;
}) {
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [visible, setVisible] = useState(false);
  const [password, passwordAction, passwordPending] = useActionState(
    signIn.bind(null, "password", staff),
    initial,
  );
  const [magic, magicAction, magicPending] = useActionState(
    signIn.bind(null, "magic", staff),
    initial,
  );
  return (
    <>
      {updated && (
        <p role="status" className="auth-feedback">
          Password updated. Sign in with your new password.
        </p>
      )}
      {!enabled && (
        <p role="status" className="auth-feedback">
          Online sign-in is temporarily unavailable.
        </p>
      )}
      <GoogleSignIn staff={staff} enabled={enabled} />
      {!staff && (
        <p className="auth-feedback">
          Power BI course students: use <strong>Continue with Google</strong>{" "}
          above to enter registration and your course portal.
        </p>
      )}
      <p className="auth-divider">or use your email</p>
      <div className="auth-modes" role="group" aria-label="Sign-in method">
        <Button
          type="button"
          variant={mode === "password" ? "outline" : "ghost"}
          size="sm"
          aria-pressed={mode === "password"}
          onClick={() => setMode("password")}
        >
          User ID &amp; Password
        </Button>
        <Button
          type="button"
          variant={mode === "magic" ? "outline" : "ghost"}
          size="sm"
          aria-pressed={mode === "magic"}
          onClick={() => setMode("magic")}
        >
          Email Magic Link
        </Button>
      </div>
      {mode === "password" ? (
        <form action={passwordAction} className="gateway-form">
          <label htmlFor="identity">User ID or email address</label>
          <input
            id="identity"
            name="identity"
            autoComplete="username"
            required
            maxLength={254}
          />
          <label htmlFor="password">Password</label>
          <div className="password-field">
            <input
              id="password"
              name="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              required
              maxLength={128}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </Button>
          </div>
          <Button type="submit" disabled={passwordPending || !enabled}>
            {passwordPending ? "Signing in…" : "Sign In"}
          </Button>
          <Feedback state={password} />
        </form>
      ) : (
        <form action={magicAction} className="gateway-form">
          <label htmlFor="magic-email">Email address</label>
          <input
            id="magic-email"
            name="identity"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
          <Button type="submit" disabled={magicPending || !enabled}>
            {magicPending ? "Sending…" : "Send sign-in link"}
          </Button>
          <Feedback state={magic} />
        </form>
      )}
      <div className="policy-links gateway-links">
        {!staff && <Link href="/register">Register</Link>}
        <Link href="/auth/recovery">Forgot Password?</Link>
        <Link href={staff ? "/login" : "/staff/login"}>
          {staff ? "Student sign-in" : "Staff Access"}
        </Link>
      </div>
    </>
  );
}

export function GoogleSignIn({
  staff = false,
  enabled,
  returnTo,
}: {
  staff?: boolean;
  enabled: boolean;
  returnTo?: string;
}) {
  const [state, action, pending] = useActionState(
    signIn.bind(null, "google", staff),
    initial,
  );
  return (
    <form action={action} className="gateway-form">
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      <Button type="submit" variant="outline" disabled={pending || !enabled}>
        <Image
          src="/google-g.png"
          alt=""
          aria-hidden="true"
          width={20}
          height={20}
          className="google-signin-icon"
        />
        {pending ? "Opening Google…" : "Continue with Google"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function RecoveryForm({
  reset,
  signedIn = false,
}: {
  reset: boolean;
  signedIn?: boolean;
}) {
  const [state, action, pending] = useActionState(
    signedIn
      ? setStudentPassword
      : reset
        ? changePassword
        : signIn.bind(null, "recovery", false),
    initial,
  );
  return (
    <form action={action} className="gateway-form full-width">
      {reset ? (
        <>
          <label htmlFor="new-password">New password</label>
          <input
            id="new-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
          <label htmlFor="confirm-password">Repeat password</label>
          <input
            id="confirm-password"
            name="confirm"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
        </>
      ) : (
        <>
          <label htmlFor="recovery-email">Email address</label>
          <input
            id="recovery-email"
            name="identity"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        </>
      )}
      <Button type="submit" disabled={pending}>
        {pending
          ? "Please wait…"
          : reset
            ? "Update password"
            : "Send recovery link"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}

export function MfaForm() {
  const [state, action, pending] = useActionState(staffMfa, initial);
  return (
    <form action={action} className="gateway-form full-width">
      <label htmlFor="mfa-code">Authenticator code</label>
      <input
        id="mfa-code"
        autoComplete="one-time-code"
        name="code"
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        required
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Verifying…" : "Verify code"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}
