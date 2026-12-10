import { NextResponse } from "next/server";
import { navigationSession } from "@/lib/navigation-server";
export async function GET() {
  return NextResponse.json(await navigationSession(true), {
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Vary: "Cookie",
    },
  });
}
