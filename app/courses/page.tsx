import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getCourses } from "@/lib/public-data";

export const metadata: Metadata = { title: "Courses", alternates: { canonical: "/courses" } };
export const revalidate = 60;

export default async function Courses() {
  const list = await getCourses();
  return <section className="frame section catalogue">
    <p className="eyebrow">Courses</p><h1>Professional learning courses.</h1>
    <p className="section-intro">Explore approved courses and their learning requirements.</p>
    {list?.length ? <div className="programme-grid catalogue-grid">{list.map((course) => <Card className="programme-card" key={course.slug}>
      <span className="programme-icon"><BookOpen size={21} aria-hidden="true" /></span>
      <p className="programme-category">{course.difficulty}</p><h3>{course.title}</h3><p className="programme-summary">{course.summary}</p>
      <p className="programme-meta">{course.availability ?? "See course details"}</p>
      <div className="programme-actions"><Button asChild variant="ghost" size="sm"><Link href={"/courses/" + course.slug}>View Details <ArrowRight size={15} aria-hidden="true" /></Link></Button></div>
    </Card>)}</div> : <Card className="empty course-empty"><BookOpen size={25} aria-hidden="true" /><h2>{list ? "No courses are listed yet." : "The course catalogue is temporarily unavailable."}</h2><p>Explore the internship catalogue for guided, project-based learning.</p><Button asChild variant="outline"><Link href="/internships">Explore Internships</Link></Button></Card>}
  </section>;
}
