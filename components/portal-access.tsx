import Image from "next/image";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { SignInForms } from "@/components/auth/forms";
import { hasGateway } from "@/lib/supabase/server";

const steps = [
  ["Complete your enrollment", "Choose an internship domain and register for your batch."],
  ["Set up your student account", "After approval, sign in with Google to get your Student ID and choose a password."],
  ["Open your workspace", "Find weekly projects, learning resources and your academy documents."],
];

export function PortalAccess({ staff = false, updated = false }: { staff?: boolean; updated?: boolean }) {
  return <section className="frame gateway-shell" aria-labelledby="gateway-title">
    <Card className="gateway-card">
      <div className="gateway-entry">
        <p className="eyebrow">{staff ? "Staff workspace" : "Student workspace"}</p>
        <h1 id="gateway-title">{staff ? "Staff sign-in" : "Welcome back"}</h1>
        <p className="section-intro">{staff ? "Staff accounts require an assigned role and an authenticator code." : "Sign in to continue where you left off."}</p>
        <SignInForms staff={staff} updated={updated} enabled={hasGateway} />
      </div>
      <div className="gateway-story">
        <Link className="gateway-brand" href="/" aria-label="Skill Set Go Edutech home">
          <Image src="/logo.webp" alt="" width={112} height={112} />
        </Link>
        <p className="eyebrow">Skill Set Go Edutech</p>
        <h2>{staff ? "Academy administration" : "Learn. Build. Prove."}</h2>
        <p>{staff ? "Manage enrollments, review submissions and support students from the staff workspace." : "Your internship, weekly projects and academy documents in one workspace."}</p>
        {!staff && <ol>{steps.map(([title, detail], i) => <li key={title}><span aria-hidden="true">{i + 1}</span><div><strong>{title}</strong><p>{detail}</p></div></li>)}</ol>}
      </div>
    </Card>
  </section>;
}
