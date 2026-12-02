"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useBatchPhase, useClock } from "@/components/batch-clock";
import { batchDate, batchPhase, countdown, type Batch } from "@/lib/batch";
import { Button } from "@/components/ui/button";

const unitLabels = ["Days", "Hours", "Minutes", "Seconds"];

export function BatchPanel({ batch }: { batch: Batch | null }) {
  const now = useClock();
  if (!batch) return <section className="batch-panel" aria-label="Internship batch"><div><p className="eyebrow">Internship batch</p><h2>Next batch dates pending</h2><p>Check back for the next registration window.</p></div></section>;
  const phase = now ? batchPhase(batch, now) : null;
  const target = phase === "scheduled" ? batch.opensAt : phase === "open" ? batch.closesAt : batch.startsAt;
  const time = now ? countdown(target, now) : null;
  const timerLabel = phase === "scheduled" ? "Registration opens in" : phase === "open" ? "Registration closes in" : "Batch starts in";
  return <section className="batch-panel" aria-labelledby="batch-title">
    <div>
      <p className="eyebrow batch-label"><CalendarDays size={15} aria-hidden="true" /> {phase === "started" ? "Internship batch" : "Upcoming batch"} · {batch.id}</p>
      <h2 id="batch-title">{phase === "started" ? "Batch started" : "Next internship batch"} <span>·</span> {batchDate(batch.startsAt)}</h2>
      <p>Registration deadline: <time dateTime={batch.closesAt}>{batchDate(batch.closesAt, true)}</time>{(phase === "closed" || phase === "started") && " · Registration closed"}</p>
    </div>
    {phase !== "started" && <div className="countdown">
      <span className="countdown-caption">{timerLabel}</span>
      <div className="countdown-values" role="timer" aria-label={timerLabel}>
        {unitLabels.map((unit, index) => <div key={unit}><strong>{time ? String(time[index]).padStart(2, "0") : "–"}</strong><span>{unit}</span></div>)}
      </div>
    </div>}
  </section>;
}

export function EnrollmentNotice({ batch }: { batch: Batch | null }) {
  const phase = useBatchPhase(batch);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const key = batch ? "ssg-dismissed:" + batch.id + ":" + batch.closesAt : "";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { if (window.sessionStorage.getItem(key)) setDismissed(key); } catch {}
      setLoadedKey(key);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key]);

  if (!batch?.announcementEnabled || key !== loadedKey || dismissed === key || phase !== "open") return null;

  return <aside className="enrollment-notice" aria-label="Enrollment announcement">
    <Button type="button" variant="ghost" size="icon" className="notice-close" aria-label="Dismiss enrollment announcement" onClick={() => {
      try { window.sessionStorage.setItem(key, "1"); } catch {}
      setDismissed(key);
    }}><X size={19} aria-hidden="true" /></Button>
    <p className="eyebrow">Registration open</p>
    <h2>Internship enrollment</h2>
    <p>Batch {batch.id} starts on {batchDate(batch.startsAt)}.</p>
    <Link href="/register">View enrollment <ArrowRight size={16} aria-hidden="true" /></Link>
  </aside>;
}
