import { NextRequest, NextResponse } from "next/server";

export function GET(request: NextRequest) {
  const url = new URL("/register", request.url);
  const domain = request.nextUrl.searchParams.get("domain");
  if (domain && /^[a-z0-9-]{1,80}$/.test(domain)) url.searchParams.set("domain", domain);
  return NextResponse.redirect(url, { status: 307, headers: { "Cache-Control": "no-store" } });
}
