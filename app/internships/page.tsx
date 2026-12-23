import type { Metadata } from "next";
import { BatchPanel } from "@/components/batch-views";
import { ProgrammeGrid } from "@/components/programmes";
import { getActiveBatch, getDomains } from "@/lib/public-data";
import { InternshipRules } from '@/components/internship-rules';

export const metadata: Metadata = { title: "Internships", alternates: { canonical: "/internships" }, description: "Find a virtual, project-based internship across 12 professional domains." };
export const revalidate = 60;

export default async function Internships() {
  const [domains, { batch }] = await Promise.all([getDomains(), getActiveBatch()]);
  return <section className="frame section catalogue">
    <p className="eyebrow">Internships</p><h1>Build skills in your chosen domain.</h1>
    <p className="section-intro">Explore guided virtual internships and find a programme that fits what you want to learn.</p>
    <BatchPanel batch={batch.id ? batch : null} />
    <div className="catalogue-grid"><ProgrammeGrid programmes={domains} batch={batch.id ? batch : null} filterable /></div>
    <InternshipRules />
  </section>;
}
