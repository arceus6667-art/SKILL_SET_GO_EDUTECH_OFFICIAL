"use client";

import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function StudentError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return <div className="auth-transit"><Card className="auth-transit-card">
    <h1>Your workspace could not load</h1>
    <p role="alert">Check your connection and try again. If your session has expired, sign in again.</p>
    <div className="student-error-actions"><Button type="button" onClick={() => { router.refresh(); reset(); }}>Try again</Button></div>
  </Card></div>;
}
