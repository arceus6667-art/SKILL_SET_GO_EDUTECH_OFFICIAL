import { timingSafeEqual } from "node:crypto";
import { deliverCompletionEmails } from "@/lib/course-email-worker";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const supplied = request.headers.get("authorization") ?? "";
  const valid = expected && Buffer.byteLength(supplied) === Buffer.byteLength(`Bearer ${expected}`) && timingSafeEqual(Buffer.from(supplied), Buffer.from(`Bearer ${expected}`));
  if (!valid) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const result = await deliverCompletionEmails(10);
  return Response.json(result, { status: result.status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
