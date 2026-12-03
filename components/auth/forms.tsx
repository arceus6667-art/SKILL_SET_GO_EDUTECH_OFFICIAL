"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { changePassword, signIn, staffMfa, setupStaffMfa, type AuthState, type StaffSetupState } from "@/app/login/actions";
import { Button } from "@/components/ui/button";

const initial: AuthState = { message: "" };

function Feedback({ state }: { state: AuthState }) {
  return state.message ? <p role={state.ok ? "status" : "alert"} className="auth-feedback">{state.message}</p> : null;
}

export function SignInForms({ staff, updated = false, enabled }: { staff: boolean; updated?: boolean; enabled: boolean }) {
  const [visible, setVisible] = useState(false);
  const [google, googleAction, googlePending] = useActionState(signIn.bind(null, "google", staff), initial);
  const [password, passwordAction, passwordPending] = useActionState(signIn.bind(null, "password", staff), initial);
  return <>
    {updated && <p role="status" className="auth-feedback">Password updated. Sign in with your new password.</p>}
    {!enabled && <p role="status" className="auth-feedback">Online sign-in is temporarily unavailable.</p>}
    <form action={googleAction} className="gateway-form">
      <Button type="submit" variant="outline" className="gateway-google" disabled={googlePending || !enabled}>
        <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 48 48">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.24 5.48-4.76 7.18l7.73 6C44.42 38.03 46.98 31.87 46.98 24.55Z" />
          <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19Z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
        </svg>
        {googlePending ? "Opening Google." : "Continue with Google"}
      </Button>
      <Feedback state={google} />
    </form>
    <p className="auth-divider">or use your User ID and password</p>
    <form action={passwordAction} className="gateway-form gateway-credentials">
      <label htmlFor="identity">User ID or email address</label>
      <input id="identity" name="identity" autoComplete="username" required maxLength={254} />
      <label htmlFor="password">Password</label>
      <div className="password-field">
        <input id="password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" required maxLength={128} />
        <Button type="button" variant="ghost" size="icon" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</Button>
      </div>
      <Button type="submit" disabled={passwordPending || !enabled}>{passwordPending ? "Signing in." : "Sign In"}</Button><Feedback state={password} />
    </form>
    <div className="policy-links gateway-links">
      {!staff && <Link href="/register">Register</Link>}
      <Link href={staff ? "/login" : "/staff/login"}>{staff ? "Student sign-in" : "Staff access"}</Link>
      <Link href="/contact">Get sign-in help</Link>
    </div>
  </>;
}

export function RecoveryForm({ reset }: { reset: boolean }) {
  const [state, action, pending] = useActionState(reset ? changePassword : signIn.bind(null, "recovery", false), initial);
  return <form action={action} className="gateway-form full-width">
    {reset ? <>
      <label htmlFor="new-password">New password</label><input id="new-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
      <label htmlFor="confirm-password">Repeat password</label><input id="confirm-password" name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
    </> : <><label htmlFor="recovery-email">Email address</label><input id="recovery-email" name="identity" type="email" autoComplete="email" required maxLength={254} /></>}
    <Button type="submit" disabled={pending}>{pending ? "Please wait." : reset ? "Update password" : "Send recovery link"}</Button><Feedback state={state} />
  </form>;
}

export function MfaForm() {
  const [state, action, pending] = useActionState(staffMfa, initial);
  return <form action={action} className="gateway-form full-width">
    <label htmlFor="mfa-code">Authenticator code</label><input id="mfa-code" autoComplete="one-time-code" name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />
    <Button type="submit" disabled={pending}>{pending ? "Verifying." : "Verify code"}</Button><Feedback state={state} />
  </form>;
}

export function StaffAuthenticatorSetup() {
  const [state, action, pending] = useActionState(setupStaffMfa, initial as StaffSetupState);
  return <form action={action} className="gateway-form full-width">
    {state.setupKey ? <>
      <p>Add a time-based account in your authenticator app using this private setup key.</p>
      <code className="break-all">{state.setupKey}</code>
      <label htmlFor="first-authenticator-code">Six-digit authenticator code</label>
      <input id="first-authenticator-code" name="code" autoComplete="one-time-code" inputMode="numeric" maxLength={6} />
      <Button type="submit" disabled={pending}>Verify and open workspace</Button>
      <Button type="submit" variant="outline" name="restart" value="yes" disabled={pending}>Start over</Button>
    </> : <Button type="submit" disabled={pending}>Set up authenticator</Button>}
    <Feedback state={state} />
  </form>;
}
