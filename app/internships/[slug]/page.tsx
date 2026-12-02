import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Clock3, Monitor } from "lucide-react";
import { ContentPage } from "@/components/content-page";
import { Button } from "@/components/ui/button";
import { batchDate } from "@/lib/batch";
import { programmes } from "@/lib/content";
import { enrollmentAvailability, formatFee, getDomains } from "@/lib/public-data";

type Props = { params: Promise<{ slug: string }> };
export const revalidate = 60;

export function generateStaticParams() { return programmes.map(({ slug }) => ({ slug })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const programme = (await getDomains()).find((item) => item.slug === slug);
  return programme ? { title: programme.title, description: programme.summary, alternates: { canonical: "/internships/" + slug } } : {};
}

export default async function InternshipDetail({ params }: Props) {
  const { slug } = await params;
  const [domains, active] = await Promise.all([getDomains(), enrollmentAvailability()]);
  const programme = domains.find((item) => item.slug === slug);
  if (!programme) notFound();
  const details = [
    ["Programme overview", programme.overview], ["Learning objectives", programme.objectives],
    ["Eligibility", programme.eligibility], ["Prerequisites", programme.prerequisites],
    ["Four-week learning roadmap", programme.roadmap], ["Project overview", programme.project],
    ["Learning resources", programme.resources], ["Programme benefits", programme.benefits],
  ] as const;
  const fee = formatFee(programme.fee, programme.currency);
  return <ContentPage title={programme.title} label={programme.category + " internship"} description={programme.summary}>
    <div className="programme-meta"><span><Clock3 size={16} aria-hidden="true" />{programme.duration}</span><span><Monitor size={16} aria-hidden="true" />{programme.delivery}</span></div>
    <div className="public-details">{details.map(([name, value]) => {
      if (!value || !value.length) return null;
      const List = name === "Four-week learning roadmap" ? "ol" : "ul";
      return <section key={name}><h2>{name}</h2>{typeof value === "string" ? <p>{value}</p> : <List>{value.map((item, i) => <li key={i}>{item}</li>)}</List>}</section>;
    })}</div>
    {fee && <p>{fee}</p>}
    {active.batch.id && <p className="availability-message">Batch {active.batch.id} starts {batchDate(active.batch.startsAt)}. Registration deadline {batchDate(active.batch.closesAt, true)}.</p>}
    <div className="page-actions">
      <Button asChild><Link href={"/register?domain=" + slug}>{active.phase === "open" && programme.enrollmentEnabled ? "Enroll Now" : "Check enrollment"} <ArrowRight size={16} aria-hidden="true" /></Link></Button>
      <Button asChild variant="outline"><Link href="/internships">All internships</Link></Button>
    </div>
  </ContentPage>;
}
