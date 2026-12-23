"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";

export function AuthTransit({
  code,
  token,
  type,
  error,
  recovery = false,
}: {
  code?: string;
  token?: string;
  type?: string;
  error?: string;
  recovery?: boolean;
}) {
  const router = useRouter();
  const started = useRef(false);
  const [message, setMessage] = useState("");
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const access_token = fragment.get("access_token"),
      refresh_token = fragment.get("refresh_token");
    const fragmentType = fragment.get("type");
    const activation = Boolean(
      access_token &&
      refresh_token &&
      ["invite", "recovery"].includes(fragmentType ?? ""),
    );
    if (activation)
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    fetch("/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        token,
        type: activation ? fragmentType : type,
        error,
        recovery,
        ...(activation ? { access_token, refresh_token } : {}),
      }),
      signal: AbortSignal.timeout(15000),
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.destination) {
          setMessage(result.error ?? "Sign-in could not be completed.");
          return;
        }
        setLoadingWorkspace(
          /^\/(student|admin|staff\/review)$/.test(result.destination),
        );
        window.location.replace(result.destination);
      })
      .catch(() =>
        setMessage(
          "We couldn't verify your session. Check your connection and sign in again.",
        ),
      );
  }, [code, token, type, error, recovery, router]);

  return (
    <div className="auth-transit">
      <Card className="auth-transit-card">
        <h1>
          {message
            ? "Account verification unavailable"
            : loadingWorkspace
              ? "Loading your workspace..."
              : "Verifying your academy account..."}
        </h1>
        {message ? (
          <>
            <p role="alert">{message}</p>
            <Link href={recovery ? "/auth/recovery" : "/login"}>
              {recovery ? "Request a new link" : "Return to sign in"}
            </Link>
          </>
        ) : (
          <p role="status">
            <span className="auth-spinner" aria-hidden="true" />
            {loadingWorkspace
              ? "Opening the authorized workspace."
              : "Please wait while we verify your session and existing candidate records."}
          </p>
        )}
      </Card>
    </div>
  );
}
