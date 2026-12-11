import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, ClipboardList, Clock3, FolderKanban, KeyRound, ShieldCheck, ScrollText, UsersRound, type LucideIcon } from "lucide-react";
import { BatchPanel, EnrollmentNotice } from "@/components/batch-views";
import { SectionHeading } from "@/components/content-page";
import { ProgrammeGrid } from "@/components/programmes";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { journey } from "@/lib/content";
import { coursePortal } from "@/lib/course-model";
import { getActiveBatch, getDomains } from "@/lib/public-data";
import { publicConfig } from "@/lib/site-config";
import { EnrollmentOffer } from "@/components/enrollment-offer";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const stepIcons = [ClipboardList, KeyRound, FolderKanban, BadgeCheck];
const benefitIcons: Record<string, LucideIcon> = { resources: BookOpen, assignments: FolderKanban, credentials: ShieldCheck, offers: ScrollText, certificates: BadgeCheck, community: UsersRound };

export const revalidate = 60;

export default async function Home() {
  const [programmes, active] = await Promise.all([getDomains(), getActiveBatch()]);
  const batch = active.batch.id ? active.batch : null;
  return <>
    <section className="hero featured-course-hero" aria-labelledby="hero-title">
      <div className="frame hero-inner">
        <div className="hero-copy">
          <p className="hero-label"><span /> Featured course · Skill Set Go Edutech</p>
          <h1 id="hero-title">Power BI<em>Applied Analytics.</em></h1>
          <p className="hero-description">Turn data into decisions. Learn Power BI, build practical dashboards and demonstrate your skills through a guided assessment.</p>
          <p className="featured-course-hours"><Clock3 size={18} aria-hidden="true" />28 estimated learning hours</p>
          <div className="hero-actions">
            <Button asChild variant="accent"><Link href={coursePortal}>Open course portal <ArrowRight size={18} aria-hidden="true" /></Link></Button>
            <Button asChild variant="outline"><Link href="/internships">Explore internships <ArrowUpRight size={17} aria-hidden="true" /></Link></Button>
          </div>
          <p className="featured-course-entry-note">Continue with Google. Your learning progress stays with your account.</p>
        </div>
        <Card className="featured-course-card">
          <div className="featured-course-card-top"><span className="featured-course-badge">Applied learning</span><Image src="/power-bi.svg" alt="Microsoft Power BI" width={54} height={72} unoptimized /></div>
          <h2>Learn it.<br />Build it.<br /><em>Show what you can do.</em></h2>
          <ol className="featured-course-path">
            <li><BookOpen size={20} aria-hidden="true" /><span><strong>Guided learning</strong><small>Two external course milestones</small></span></li>
            <li><FolderKanban size={20} aria-hidden="true" /><span><strong>Practical experience</strong><small>Three Power BI assignments</small></span></li>
            <li><BadgeCheck size={20} aria-hidden="true" /><span><strong>Demonstrate your skills</strong><small>Final assessment and completion certificate</small></span></li>
          </ol>
          <Link className="featured-course-details" href="/courses">See course details <ArrowUpRight size={17} aria-hidden="true" /></Link>
        </Card>
      </div>
    </section>
    <div className="frame batch-wrap"><BatchPanel batch={batch} /></div>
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
    {publicConfig.benefits.length > 0 && <section className="frame section benefits-section" aria-labelledby="benefits-title">
      <SectionHeading label="Programme benefits" id="benefits-title" title="What your internship includes." />
      <div className="programme-grid">{publicConfig.benefits.map((benefit) => {
        const Icon = benefitIcons[benefit.key];
        return <Card className="benefit-card" key={benefit.key}><Icon size={24} aria-hidden="true" /><h3>{benefit.title}</h3><p>{benefit.text}</p></Card>;
      })}</div>
      <div className="benefits-action"><Button asChild variant="outline"><Link href="/verify">Verify a credential <ArrowUpRight size={17} aria-hidden="true" /></Link></Button></div>
    </section>}
    <EnrollmentOffer />
    <EnrollmentNotice batch={batch} />
  </>;
}
