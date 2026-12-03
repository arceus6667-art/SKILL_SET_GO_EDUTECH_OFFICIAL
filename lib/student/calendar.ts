export const studentTimeZone = "Asia/Kolkata";

export function dateKey(date: Date) {
  const values = new Intl.DateTimeFormat("en-GB", {
    timeZone: studentTimeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"].map((type) => values.find((part) => part.type === type)?.value).join("-");
}

const utc = (key: string) => new Date(key + "T00:00:00Z");

export function calendarKey(value: string | undefined, fallback: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1901-01-01" || value > "9998-12-31") return fallback;
  const date = utc(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : fallback;
}

export function shiftDay(key: string, amount: number) {
  const date = utc(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function weekStart(key: string) {
  return shiftDay(key, -utc(key).getUTCDay());
}

export function istMidnight(key: string) {
  return new Date(key + "T00:00:00+05:30").toISOString();
}

export function dayLabel(key: string, includeYear = false) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short", ...(includeYear && { year: "numeric" }) }).format(utc(key));
}

export function deadlineLabel(value: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: studentTimeZone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value)) + " IST";
}
