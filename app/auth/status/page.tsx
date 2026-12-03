import Link from "next/link";
import { ContentPage } from "@/components/content-page";
import { Button } from "@/components/ui/button";

export default async function Status({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const { state } = await searchParams;
  const title = state === "pending" ? "Enrollment is pending" : state === "suspended" ? "Account access is restricted" : "Staff access is restricted";
  return <ContentPage label="Account access" title={title}>
    <p>{state === "pending" ? "Workspace access begins after your application and enrollment are approved." : "Contact support if you believe you should have access."}</p>
    {state === "pending" && <p><Link href="/auth/student-credentials">Check approval and get your Student ID</Link></p>}
    <Button asChild variant="outline"><Link href="/contact">Contact support</Link></Button>
  </ContentPage>;
}
