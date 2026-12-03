import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, ClipboardList, FolderKanban, KeyRound, ShieldCheck, ScrollText, UsersRound, type LucideIcon } from "lucide-react";
import { BatchPanel, EnrollmentNotice } from "@/components/batch-views";
import { SectionHeading } from "@/components/content-page";
import { ProgrammeGrid } from "@/components/programmes";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { description, journey, name } from "@/lib/content";
import { getActiveBatch, getDomains } from "@/lib/public-data";
import { homeContent, siteAnnouncements } from "@/lib/cms";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const stepIcons = [ClipboardList, KeyRound, FolderKanban, BadgeCheck];
const benefitIcons: Record<string, LucideIcon> = { resources: BookOpen, assignments: FolderKanban, credentials: ShieldCheck, offers: ScrollText, certificates: BadgeCheck, community: UsersRound };

export const revalidate = 60;

export default async function Home() {
  const [programmes, active, content, notices] = await Promise.all([getDomains(), getActiveBatch(), homeContent(), siteAnnouncements()]);
  const batch = active.batch.id ? active.batch : null;
  return <>
    <section className="hero" aria-labelledby="hero-title">
      <div className="frame hero-inner">
        <div className="hero-copy">
          <p className="hero-label"><span /> {content.label ?? "Internship management platform"}</p>
          <h1 id="hero-title"><span>{content.lead ?? "Learn."}</span><em>{content.emphasis ?? "Build."}</em><span>{content.title ?? "Prove Your Potential."}</span></h1>
          <p className="hero-description">{content.description ?? description}</p>
          <div className="hero-actions">
            <Button asChild><Link href="/internships">Explore Internships <ArrowRight size={18} aria-hidden="true" /></Link></Button>
            <Button asChild variant="outline"><Link href="#how-it-works">How It Works <ArrowDown size={17} aria-hidden="true" /></Link></Button>
          </div>
        </div>
        <div className="hero-visual">
          <div className="logo-mount"><Image src="/logo.webp" alt={name + " — Learn. Build. Prove."} width={722} height={720} sizes="(max-width: 650px) 70vw, (max-width: 900px) 365px, 430px" className="hero-logo" preload /></div>
        </div>
      </div>
    </section>
    <div className="frame batch-wrap"><BatchPanel batch={batch} /></div>
    {notices.length>0&&<aside className="frame section" aria-label="Announcements">{notices.map(n=><Card key={n.id}><h2>{n.title}</h2><p>{n.body}</p></Card>)}</aside>}
    <section className="frame section programmes-section" aria-labelledby="programmes-title">
      <SectionHeading label="Explore programmes" id="programmes-title" title="Find your internship domain." text="Choose from 12 professional domains and build your skills through guided projects." />
      <ProgrammeGrid programmes={programmes} batch={batch} />
    </section>
    <section className="journey-section" id="how-it-works" aria-labelledby="journey-title">
      <div className="frame section">
        <SectionHeading label="How it works" id="journey-title" title="Your internship from start to finish." />
        <ol className="journey-grid">{journey.map((step, index) => {
          const Icon = stepIcons[index];
          return <li key={step.title}><span className="step-icon"><Icon size={22} aria-hidden="true" /></span><h3>{step.title}</h3><p>{step.text}</p></li>;
        })}</ol>
      </div>
    </section>
    {content.benefits.length > 0 && <section className="frame section benefits-section" aria-labelledby="benefits-title">
      <SectionHeading label="Programme benefits" id="benefits-title" title="What your internship includes." />
      <div className="programme-grid">{content.benefits.map((benefit) => {
        const Icon = benefitIcons[benefit.key] ?? BadgeCheck;
        return <Card className="benefit-card" key={benefit.key}><Icon size={24} aria-hidden="true" /><h3>{benefit.title}</h3><p>{benefit.text}</p></Card>;
      })}</div>
      <div className="benefits-action"><Button asChild variant="outline"><Link href="/verify">Verify a credential <ArrowUpRight size={17} aria-hidden="true" /></Link></Button></div>
    </section>}
    <EnrollmentNotice batch={batch} />
  </>;
}
