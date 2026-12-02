import { NextRequest, NextResponse } from "next/server";
import { enrollmentAvailability, getDomains } from "@/lib/public-data";

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("domain");
  const [domains, active] = await Promise.all([getDomains(), enrollmentAvailability()]);
  const selected = domains.find((programme) => programme.slug === slug);
  const fallback = new URL("/register", request.url);
  if (selected) fallback.searchParams.set("domain", selected.slug);
  const safeForm = active.url && /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)/.test(active.url);
  const canRegister = selected?.enrollmentEnabled && active.phase === "open" && active.mode === "external" && safeForm;
  return NextResponse.redirect(canRegister && active.url ? active.url : fallback, { status: 307, headers: { "Cache-Control": "no-store" } });
}
