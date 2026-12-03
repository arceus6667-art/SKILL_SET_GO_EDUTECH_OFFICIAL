import { AdminPage } from "@/components/admin/workspace";
import type { Query } from "@/lib/admin/data";

export default async function Overview({ searchParams }: { searchParams: Promise<Query> }) {
  return <AdminPage section="overview" query={await searchParams} />;
}
