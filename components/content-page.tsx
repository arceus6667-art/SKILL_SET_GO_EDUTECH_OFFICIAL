import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Card } from "@/components/ui/card";

export function SectionHeading({ label, title, text, id }: { label: string; title: string; text?: string; id?: string }) {
  return <div className="section-heading">
    <p className="eyebrow">{label}</p>
    <h2 id={id}>{title}</h2>
    {text && <p className="section-intro">{text}</p>}
  </div>;
}

export function ContentPage({ title, label, description, children }: { title: string; label?: string; description?: string; children?: ReactNode }) {
  return <section className="frame content-frame">
    <Link className="back-link" href="/"><ArrowLeft size={16} aria-hidden="true" /> Back to home</Link>
    <Card className="content-card">
      {label && <p className="eyebrow">{label}</p>}
      <h1>{title}</h1>
      {description && <p className="section-intro">{description}</p>}
      {children && <div className="content-body">{children}</div>}
    </Card>
  </section>;
}
