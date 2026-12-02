import type { MetadataRoute } from "next";
import { navigation, information } from "@/lib/content";
import { getCourses, getDomains } from "@/lib/public-data";
import { siteUrl } from "@/lib/site-config";

export const revalidate = 60;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [domains, courses] = await Promise.all([getDomains(), getCourses()]);
  const paths = [...navigation.map(({ href }) => href), "/register", ...information.filter(({ href }) => !href.startsWith("/staff")).map(({ href }) => href), ...domains.map(({ slug }) => "/internships/" + slug), ...(courses ?? []).map(({ slug }) => "/courses/" + slug)];
  return paths.map((path) => ({ url: new URL(path, siteUrl).href }));
}
