import Link from "next/link";
import { ContentPage } from "@/components/content-page";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <ContentPage title="Page not found" description="This page may have moved or the address may be incorrect.">
    <Button asChild><Link href="/internships">Browse internships</Link></Button>
  </ContentPage>;
}
