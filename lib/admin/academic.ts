import "server-only";
import { sessionDb } from "@/lib/supabase/server";
import { filters, param, type Choice, type Query, type Row } from "./data";
import type { Section } from "./modules";

export const academicSections: Section[] = ["batches","website-management","weekly-tracking","tasks","resources","submissions","notifications","support","community-management"];
export type AcademicData = { rows: Row[]; batches: Choice[]; domains: Choice[]; people?: Choice[]; total: number; pending?: number; assessed?: number };
export async function academicRead(section: Section, query: Query, id?: string, offset=0, limit=15): Promise<AcademicData | null> {
  const db = await sessionDb();
  if (!db) return null;
  const v = { ...filters(query,id,offset,limit), state: param(query.status) || null, tab: param(query.tab) };
  const result = await db.rpc("ssg_academic_read", { section, v }).abortSignal(AbortSignal.timeout(12000));
  return result.data?.status === "ok" ? result.data as AcademicData : null;
}
export const list = (value: unknown): Row[] => Array.isArray(value) ? value : [];
export const record = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
export const cell = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";
export const dateIst = (v: unknown) => {
  const time = Date.parse(cell(v));
  return Number.isFinite(time) ? new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(time) : "—";
};
export const inputIst = (v: unknown) => {
  const time = Date.parse(cell(v));
  return Number.isFinite(time) ? new Date(time+330*60000).toISOString().slice(0,16) : "";
};
