import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentPage } from "@/components/content-page";
import { getCourses } from "@/lib/public-data";

type Props = { params: Promise<{ slug: string }> };
export const revalidate = 60;
async function findCourse(slug: string) { return (await getCourses())?.find((course) => course.slug === slug); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const item = await findCourse(slug);
  return item ? { title: item.title, description: item.summary, alternates: { canonical: "/courses/" + slug } } : {};
}

export default async function Course({ params }: Props) {
  const course = await findCourse((await params).slug);
  if (!course) notFound();
  return <ContentPage label={course.difficulty} title={course.title} description={course.summary}>
    {course.description && <p className="policy-copy">{course.description}</p>}
    {course.availability && <p className="availability-message">{course.availability}</p>}
  </ContentPage>;
}
