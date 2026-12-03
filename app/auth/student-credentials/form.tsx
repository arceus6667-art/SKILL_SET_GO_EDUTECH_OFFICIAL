"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { setStudentPassword } from "./actions";

export function StudentPasswordForm() {
  const [message, action, busy] = useActionState(setStudentPassword, "");
  if (message.startsWith("Password saved.")) return <div><p role="status">{message}</p><Link href="/login">Open student sign-in</Link></div>;
  return <form action={action} className="gateway-form full-width">
    <label htmlFor="new-student-password">New password</label>
    <input id="new-student-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
    <label htmlFor="repeat-student-password">Repeat password</label>
    <input id="repeat-student-password" name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
    <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save password"}</Button>
    {message && <p role="alert">{message}</p>}
  </form>;
}
