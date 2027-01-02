import Link from "next/link";
import { ContentPage } from "@/components/content-page";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { sessionDb, hasGateway } from "@/lib/supabase/server";
import { GoogleSignIn } from "@/components/auth/forms";
import { navigationSession } from "@/lib/navigation-server";
import { workspaceHome } from "@/lib/navigation-model";
import { coursePortal } from "@/lib/course-model";
import { courseRegistration } from "@/lib/course-registration";

export const dynamic="force-dynamic";
export default async function Status() {
  const db=await sessionDb(), user=db ? (await db.auth.getUser()).data.user : null;
  if(!user || !db) redirect('/login');
  const [nav,profile,course]=await Promise.all([
    navigationSession(),db.from('profiles').select('status').eq('id',user.id).maybeSingle(),
    db.from('course_enrollments').select('registration_completed_at').eq('user_id',user.id).eq('status','active').limit(1).maybeSingle(),
  ]);
  if(profile.data?.status==='suspended') return <ContentPage label="Account access" title="Account access is restricted"><p>Contact staff to resolve the restriction on this account.</p><Button asChild variant="outline"><Link href="/contact">Contact support</Link></Button></ContentPage>;
  if(['admin','reviewer','mfa','course','registration','student'].includes(nav.kind)) redirect(workspaceHome(nav));
  const enrolled = await db.rpc('ssg_course_action', { p_action: 'enroll', p_data: {} });
  if (!enrolled.error && enrolled.data?.id) redirect(courseRegistration);
  if(course.data) return <ContentPage label="Enrollment approved" title="Continue to your course">
    <p>Your enrollment is approved. Continue with your Google account to restore course access and complete or correct any required registration details.</p>
    <GoogleSignIn enabled={hasGateway} returnTo={coursePortal} />
  </ContentPage>;
  return <ContentPage label="Account details" title="Complete your enrollment details">
    <p>Your account is signed in. Open the course registration form to enter or correct your official name and required details. The form explains each missing or invalid field; you do not need to wait for manual course approval.</p>
    <Button asChild variant="accent"><Link href={courseRegistration}>Open course registration</Link></Button>
  </ContentPage>;
}
