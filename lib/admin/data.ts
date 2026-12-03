import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { orderPattern } from "@/lib/payments/cashfree";
import type { Section } from "./modules";

export type Row = Record<string, unknown>;
export type Choice = { id: string; label: string };
export type Query = Record<string, string | string[] | undefined>;
export type AdminData = {
  status: "ok"; rows: Row[]; total: number; batches: Choice[]; domains: Choice[];
  metrics: Record<string, number>; weekly: Row[]; register: Row[]; payments: Row[];
};
export const getAdminAccess = cache(accountAccess);

export async function requireAdminPage() {
  const access = await getAdminAccess();
  if (access.status === "signed-out") redirect("/staff/login");
  if (access.status === "mfa") redirect("/staff/mfa");
  if (access.status === "suspended") redirect("/auth/status?state=suspended");
  if (access.status !== "admin" && access.status !== "unavailable") redirect("/auth/status?state=staff");
  return access;
}
export const uuid = (value: unknown) => typeof value === "string" && orderPattern.test(value) ? value : null;
export const param = (value: Query[string]) => typeof value === "string" ? value : "";
export function filters(query: Query, id?: string, offset = 0, limit = 10) {
  return { batch: uuid(query.batch), domain: uuid(query.domain), id: uuid(id), q: param(query.q).slice(0,120),
    status: param(query.status).slice(0,40) || null, offset, limit };
}
export async function adminRead(section: Section, filter: ReturnType<typeof filters>): Promise<AdminData | null> {
  const db = await sessionDb();
  if (!db) return null;
  const { data, error } = await db.rpc("ssg_admin_read", { p_section: section, p_filter: filter }).abortSignal(AbortSignal.timeout(12000));
  return !error && data?.status === "ok" ? data as AdminData : null;
}
