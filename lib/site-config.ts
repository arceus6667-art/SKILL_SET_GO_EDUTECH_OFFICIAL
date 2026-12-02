import { batchPhase, type Batch } from "@/lib/batch";
import { benefits } from "@/lib/content";

function httpsUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const siteUrl = httpsUrl(process.env.SITE_URL) ?? (vercelHost ? httpsUrl("https://" + vercelHost) : undefined) ?? "https://skillsetgoedu.in";

const batch: Batch = {
  id: process.env.SSG_BATCH_ID?.trim() || "SSG-DEC-2026",
  startsAt: process.env.SSG_BATCH_START_AT || "2026-12-15T00:00:00+05:30",
  opensAt: process.env.SSG_BATCH_REGISTRATION_OPENS_AT || "2026-11-25T00:00:00+05:30",
  closesAt: process.env.SSG_BATCH_REGISTRATION_CLOSES_AT || "2026-12-07T23:59:59+05:30",
  announcementEnabled: process.env.SSG_BATCH_ANNOUNCEMENT_ENABLED !== "false",
};

const timestamps = [batch.opensAt, batch.closesAt, batch.startsAt];
const hasValidSchedule = timestamps.every((value) => /T\d{2}:\d{2}:\d{2}\+05:30$/.test(value) && Number.isFinite(Date.parse(value)))
  && Date.parse(batch.opensAt) < Date.parse(batch.closesAt)
  && Date.parse(batch.closesAt) <= Date.parse(batch.startsAt);

export const publicConfig = {
  batch: process.env.SSG_BATCH_ENABLED !== "false" && hasValidSchedule ? batch : null,
  enrollmentUrl: httpsUrl(process.env.SSG_ENROLLMENT_URL),
  studentPortalUrl: httpsUrl(process.env.SSG_STUDENT_PORTAL_URL),
  staffPortalUrl: httpsUrl(process.env.SSG_STAFF_PORTAL_URL),
  verificationUrl: httpsUrl(process.env.SSG_VERIFICATION_URL),
  contactEmail: /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(process.env.SSG_CONTACT_EMAIL ?? "") ? process.env.SSG_CONTACT_EMAIL : undefined,
  social: [
    { label: "LinkedIn", href: httpsUrl(process.env.SSG_LINKEDIN_URL) },
    { label: "Instagram", href: httpsUrl(process.env.SSG_INSTAGRAM_URL) },
  ],
  benefits: benefits.filter((benefit) => benefit.enabled),
};

export function currentRegistrationPhase() {
  const { batch } = publicConfig;
  return batch ? batchPhase(batch, Date.now()) : null;
}
