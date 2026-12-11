import Image from "next/image";
import { redirect } from "next/navigation";
import { navigationSession } from "@/lib/navigation-server";
import { workspaceHome } from "@/lib/navigation-model";
import { Card } from "@/components/ui/card";
import { SignInForms } from "@/components/auth/forms";
import { hasGateway } from "@/lib/supabase/server";

const steps = [
  [
    "Complete official enrollment",
    "Select a domain and follow the instructions for your batch.",
  ],
  [
    "Receive portal access",
    "Use your approved account after your enrollment is confirmed.",
  ],
  [
    "Begin your learning journey",
    "Find your guided assignments, learning resources and credentials.",
  ],
];

export async function PortalAccess({
  staff = false,
  updated = false,
}: {
  staff?: boolean;
  updated?: boolean;
}) {
  const session = await navigationSession();
  if (!["public", "loading", "account"].includes(session.kind))
    redirect(workspaceHome(session));
  return (
    <section className="frame gateway-shell">
      <Card className="gateway-card">
        <div className="gateway-story">
          <Image
            src="/logo.webp"
            alt="Skill Set Go Edutech"
            width={110}
            height={110}
          />
          <p className="eyebrow">Skill Set Go Edutech</p>
          <h2>Learn with purpose. Build with confidence.</h2>
          <p>
            Find your assignments, learning resources and approved documents in
            one secure workspace.
          </p>
          <ol>
            {steps.map(([title, detail], i) => (
              <li key={title}>
                <span aria-hidden="true">{i + 1}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="gateway-entry">
          <p className="eyebrow">
            {staff ? "Staff workspace" : "Your learning workspace"}
          </p>
          <h1>{staff ? "Staff sign-in" : "Welcome Back"}</h1>
          <p className="section-intro">
            {staff
              ? "Staff accounts require an assigned role and an authenticator code."
              : "Sign in to continue where you left off."}
          </p>
          <SignInForms staff={staff} updated={updated} enabled={hasGateway} />
        </div>
      </Card>
    </section>
  );
}
