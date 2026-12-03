"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { WorkspaceLoading } from "@/components/auth/workspace-loading";

export function AuthTransit({ code, token, type, error, recovery = false }: { code?: string; token?: string; type?: string; error?: string; recovery?: boolean }) {
  const router = useRouter();
  const started = useRef(false);
  const [message, setMessage] = useState("");
  const [workspace, setWorkspace] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetch("/auth/session", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, token, type, error, recovery }), signal: AbortSignal.timeout(15000),
    }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.destination) { setMessage(result.error ?? "Sign-in could not be completed."); return; }
      if (/^\/(student|admin|staff\/review)$/.test(result.destination)) setWorkspace(result.destination);
      router.replace(result.destination);
    }).catch(() => setMessage("We couldn't verify your session. Check your connection and sign in again."));
  }, [code, token, type, error, recovery, router]);

  useEffect(() => {
    if (!workspace) return;
    const timer = window.setTimeout(() => setMessage("The workspace request timed out. Try opening it again."), 20000);
    return () => window.clearTimeout(timer);
  }, [workspace]);

  if (workspace && !message) return <WorkspaceLoading />;
  return <div className="auth-transit"><Card className="auth-transit-card">
    <h1>{message ? "Account verification unavailable" : "Verifying your academy account..."}</h1>
    {message ? <><p role="alert">{message}</p><Link href={workspace || (recovery ? "/auth/recovery" : "/login")}>{workspace ? "Retry workspace" : recovery ? "Request a new link" : "Return to sign in"}</Link></>
      : <p role="status"><span className="auth-spinner" aria-hidden="true" />Please wait while we verify your session and existing candidate records.</p>}
  </Card></div>;
}
