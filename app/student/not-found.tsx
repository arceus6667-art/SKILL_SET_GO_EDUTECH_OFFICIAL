import Link from "next/link";
import { Card } from "@/components/ui/card";

export default function StudentNotFound() {
  return <div className="auth-transit"><Card className="auth-transit-card">
    <h1>Workspace page unavailable</h1><p>This page or enrollment could not be opened.</p>
    <Link href="/student">Go to Today</Link>
  </Card></div>;
}
