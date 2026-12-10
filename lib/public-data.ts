import "server-only";
import { cache } from "react";
import { batchPhase, type Batch } from "@/lib/batch";
import { programmes, type Programme } from "@/lib/content";
import { publicConfig } from "@/lib/site-config";
import { publicDb } from "@/lib/supabase/server";
import { enrollmentFeeMinor, offerBenefits } from "@/lib/offer";

export type Course = { slug: string; title: string; summary: string; description: string | null; difficulty: string; availability: string | null };
export type PolicyKind = "terms" | "privacy" | "refund";
export type Policy = { id: string; kind: PolicyKind; version: string; body: string; published_at: string };
export type Domain = Programme & { overview?: string; objectives?: string[]; eligibility?: string; prerequisites?: string; roadmap?: string[]; resources?: string[]; benefits?: string[]; fee?: number; currency?: string };
export type ActiveBatch = { batch: Batch; mode: "internal" | "external" | "closed"; url?: string };

const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : undefined;

export const getDomains = cache(async (): Promise<Domain[]> => {
  const db = publicDb();
  if (!db) return programmes.map(item=>({...item,fee:enrollmentFeeMinor,currency:"INR",benefits:offerBenefits}));
  const { data, error } = await db.from("internship_domains").select("slug,title,category,summary,duration,delivery,enrollment_enabled,overview,objectives,eligibility,prerequisites,roadmap,project,resources,benefits,fee_minor,currency");
  if (error) return programmes.map(item=>({...item,fee:enrollmentFeeMinor,currency:"INR",benefits:offerBenefits}));
  return data.map((row) => ({
    slug: row.slug, title: row.title, category: row.category, summary: row.summary, duration: row.duration, delivery: row.delivery, enrollmentEnabled: row.enrollment_enabled,
    overview: row.overview ?? undefined, objectives: strings(row.objectives), eligibility: row.eligibility ?? undefined, prerequisites: row.prerequisites ?? undefined,
    roadmap: strings(row.roadmap), project: row.project ?? "", resources: strings(row.resources), benefits: offerBenefits, fee: enrollmentFeeMinor, currency: "INR",
  })).sort((a, b) => {
    const rank = (slug: string) => programmes.findIndex((programme) => programme.slug === slug);
    return (rank(a.slug) + programmes.length + 1) % (programmes.length + 1) - (rank(b.slug) + programmes.length + 1) % (programmes.length + 1) || a.title.localeCompare(b.title);
  });
});

export const getCourses = cache(async (): Promise<Course[] | null> => {
  const db = publicDb();
  if (!db) return null;
  const { data, error } = await db.from("courses").select("slug,title,summary,description,difficulty,availability").order("title");
  return error ? null : data;
});

export const getPolicies = cache(async (): Promise<Policy[] | null> => {
  const db = publicDb();
  if (!db) return null;
  const { data, error } = await db.from("policy_versions").select("id,kind,version,body,published_at").order("kind");
  return error ? null : data;
});

export const getActiveBatch = cache(async (): Promise<ActiveBatch> => {
  const db = publicDb();
  const fallback: ActiveBatch = {
    batch: publicConfig.batch ? { ...publicConfig.batch, registrationClosed: !publicConfig.enrollmentUrl } : { id: "", opensAt: "", closesAt: "", startsAt: "", announcementEnabled: false, registrationClosed: true },
    mode: publicConfig.enrollmentUrl ? "external" : "closed", url: publicConfig.enrollmentUrl,
  };
  if (!db) return fallback;
  const { data, error } = await db.from("batches").select("code,starts_at,opens_at,closes_at,registration_mode,external_url,announcement_enabled").order("starts_at");
  if (error || !data.length) return { ...fallback, mode: "closed", url: undefined, batch: { ...fallback.batch, registrationClosed: true } };
  const now = Date.now();
  const selected = data.find((item) => Date.parse(item.opens_at) <= now && Date.parse(item.closes_at) > now)
    ?? data.find((item) => Date.parse(item.starts_at) > now) ?? data.at(-1)!;
  return { mode: selected.registration_mode, url: selected.external_url ?? undefined, batch: {
    id: selected.code, startsAt: selected.starts_at, opensAt: selected.opens_at, closesAt: selected.closes_at,
    announcementEnabled: selected.announcement_enabled, registrationClosed: selected.registration_mode === "closed",
  } };
});

export async function enrollmentAvailability() {
  const active = await getActiveBatch();
  const phase = active.batch.id ? batchPhase(active.batch, Date.now()) : "closed";
  return { ...active, phase };
}

export function formatFee(fee: number | undefined, currency = "INR") {
  return fee === undefined ? null : fee === 0 ? "Free Enrollment" : new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(fee / 100);
}
