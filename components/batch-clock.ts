"use client";

import { useSyncExternalStore } from "react";
import { batchPhase, type Batch } from "@/lib/batch";

function subscribe(callback: () => void) {
  const timer = window.setInterval(callback, 1000);
  document.addEventListener("visibilitychange", callback);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", callback);
  };
}

const serverSnapshot = () => null;
const clockSnapshot = () => Math.floor(Date.now() / 1000) * 1000;

export function useClock() {
  return useSyncExternalStore<number | null>(subscribe, clockSnapshot, serverSnapshot);
}

export function useBatchPhase(batch: Batch | null) {
  return useSyncExternalStore(subscribe, () => batch ? batchPhase(batch, Date.now()) : null, serverSnapshot);
}
