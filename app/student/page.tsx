import { TodayView } from "@/components/student/views";
import { studentContext } from "@/lib/student/data";
import { firstString, type StudentQuery } from "@/lib/student/routes";

export default async function Student({ searchParams }: { searchParams: Promise<StudentQuery> }) {
  const { enrollment } = await searchParams;
  const context = await studentContext(firstString(enrollment));
  return <TodayView context={context} />;
}
