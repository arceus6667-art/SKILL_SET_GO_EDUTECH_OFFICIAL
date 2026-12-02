"use client";

import { ContentPage } from "@/components/content-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <ContentPage title="This page couldn’t load" description="Try again to reload the page.">
    <Button type="button" onClick={reset}>Try again</Button>
  </ContentPage>;
}
