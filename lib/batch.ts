export const programmeTimeZone = "Asia/Kolkata";

export type Batch = {
  id: string;
  startsAt: string;
  opensAt: string;
  closesAt: string;
  announcementEnabled: boolean;
  registrationClosed?: boolean;
};

export type BatchPhase = "scheduled" | "open" | "closed" | "started";

export function batchPhase(batch: Batch, now: number): BatchPhase {
  if (now >= Date.parse(batch.startsAt)) return "started";
  if (batch.registrationClosed || now >= Date.parse(batch.closesAt)) return "closed";
  if (now >= Date.parse(batch.opensAt)) return "open";
  return "scheduled";
}

export function countdown(target: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(target) - now) / 1000));
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
}

export function batchDate(value: string, includeTime = false) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: programmeTimeZone, day: "numeric", month: "long", year: "numeric",
    ...(includeTime && { hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
  }).format(new Date(value));
}
