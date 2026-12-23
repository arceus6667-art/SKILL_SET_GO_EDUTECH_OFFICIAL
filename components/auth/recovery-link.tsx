"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { AuthTransit } from "./transit";
export function RecoveryLink({ children }: { children: ReactNode }) {
  const activation = useSyncExternalStore(subscribe, readFragment, () => null);
  if (activation === null)
    return <p role="status">Checking your recovery link…</p>;
  return activation ? <AuthTransit recovery /> : children;
}
function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
function readFragment() {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  return Boolean(
    hash.get("access_token") &&
    hash.get("refresh_token") &&
    ["invite", "recovery"].includes(hash.get("type") ?? ""),
  );
}
