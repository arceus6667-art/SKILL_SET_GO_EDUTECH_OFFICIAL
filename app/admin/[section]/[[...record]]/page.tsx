import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/workspace";
import type { Query } from "@/lib/admin/data";
import { modules } from "@/lib/admin/modules";

export default async function Management({ params, searchParams }: {
  params: Promise<{ section: string; record?: string[] }>; searchParams: Promise<Query>;
}) {
  const [{ section, record }, query] = await Promise.all([params, searchParams]);
  const sectionEntry = modules.find(([slug]) => slug === section);
  if (!sectionEntry || sectionEntry[0] === "overview" || (record?.length ?? 0) > 1) notFound();
  return <AdminPage section={sectionEntry[0]} id={record?.[0]} query={query} />;
}
