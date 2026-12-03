import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ContentPage } from "@/components/content-page";
import { sessionDb } from "@/lib/supabase/server";
import { StudentPasswordForm } from "./form";

export const metadata: Metadata = { title: "Student access", robots: { index: false, follow: false } };

export default async function StudentCredentialsPage() {
  const db = await sessionDb();
  const identity = await db?.auth.getUser();
  if (!db || !identity?.data.user?.email_confirmed_at) redirect("/login");
  const result = await db.rpc("ssg_claim_google_enrollment");
  const claim = result.data;
  return <ContentPage title="Your student access">
    {result.error ? <p role="alert">We couldn’t check your enrollment. Refresh or try again later.</p>
      : claim?.status !== "ok" ? <p>Workspace access begins after payment verification and enrollment approval. Return here after approval to check again.</p>
      : <>
        <p>Your student User ID is <strong>{claim.login_id}</strong>.</p>
        {claim.needs_password && <><p>Choose a private password of at least 12 characters to use with this ID.</p><StudentPasswordForm /></>}
        <p><Link href="/student">Open Student Workspace</Link></p>
      </>}
  </ContentPage>;
}
