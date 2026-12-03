import "server-only";
import { cache } from "react";
import { batchPhase, type Batch } from "@/lib/batch";
import { programmes, type Programme } from "@/lib/content";
import { publicConfig } from "@/lib/site-config";
import { publicDb } from "@/lib/supabase/server";

export type Course = { slug: string; title: string; summary: string; description: string | null; difficulty: string; availability: string | null };
export type PolicyKind = "terms" | "privacy" | "refund";
export type Policy = { id: string; kind: PolicyKind; version: string; body: string; published_at: string };
export type Domain = Programme & { overview?: string; objectives?: string[]; eligibility?: string; prerequisites?: string; roadmap?: string[]; resources?: string[]; benefits?: string[]; fee?: number; currency?: string };
export type ActiveBatch = { batch: Batch; mode: "internal" | "closed"; allowedDomains?: string[] };

const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : undefined;

export const getDomains = cache(async (): Promise<Domain[]> => {
  const db = publicDb();
  if (!db) return [...programmes];
  const active = await getActiveBatch();
  const { data, error } = await db.from("internship_domains").select("id,slug,title,category,summary,duration,delivery,enrollment_enabled,overview,objectives,eligibility,prerequisites,roadmap,project,resources,benefits,fee_minor,currency");
  if (error) return [...programmes];
  return data.map((row) => ({
    slug: row.slug, title: row.title, category: row.category, summary: row.summary, duration: row.duration, delivery: row.delivery, enrollmentEnabled: row.enrollment_enabled && (!active.allowedDomains || active.allowedDomains.includes(row.id)),
    overview: row.overview ?? undefined, objectives: strings(row.objectives), eligibility: row.eligibility ?? undefined, prerequisites: row.prerequisites ?? undefined,
    roadmap: strings(row.roadmap), project: row.project ?? "", resources: strings(row.resources), benefits: strings(row.benefits), fee: row.fee_minor ?? undefined, currency: row.currency ?? undefined,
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
    batch: publicConfig.batch ? { ...publicConfig.batch, registrationClosed: true } : { id: "", opensAt: "", closesAt: "", startsAt: "", announcementEnabled: false, registrationClosed: true },
    mode: "closed",
  };
  if (!db) return fallback;
  const { data, error } = await db.from("batches").select("code,starts_at,opens_at,closes_at,registration_mode,announcement_enabled,allowed_domain_ids").eq("published",true).order("starts_at");
  if (error) return fallback;
  if (!data.length) return { mode:"closed",batch:{id:"",startsAt:"",opensAt:"",closesAt:"",announcementEnabled:false,registrationClosed:true} };
  const now = Date.now();
  const selected = data.find((item) => Date.parse(item.opens_at) <= now && Date.parse(item.closes_at) > now)
    ?? data.find((item) => Date.parse(item.starts_at) > now) ?? data.at(-1)!;
  return { allowedDomains: selected.allowed_domain_ids ?? undefined, mode: selected.registration_mode === "internal" ? "internal" : "closed", batch: {
    id: selected.code, startsAt: selected.starts_at, opensAt: selected.opens_at, closesAt: selected.closes_at,
    announcementEnabled: selected.announcement_enabled, registrationClosed: selected.registration_mode !== "internal",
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
