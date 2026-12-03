import { cashfreeConfigured, orderPattern, reconcile } from "@/lib/payments/cashfree";
import { verifyCashfreeSignature } from "@/lib/payments/signature";

export async function POST(request: Request) {
  if (!cashfreeConfigured) return new Response("Payment gateway not configured", { status: 503 });
  const raw = await request.text();
  if (raw.length > 65536 || !verifyCashfreeSignature(raw, request.headers.get("x-webhook-timestamp"),
    request.headers.get("x-webhook-signature"), process.env.CASHFREE_SECRET_KEY!)) return new Response("Invalid signature", { status: 401 });
  try {
    const event = JSON.parse(raw);
    if (!["PAYMENT_SUCCESS_WEBHOOK", "PAYMENT_FAILED_WEBHOOK", "PAYMENT_USER_DROPPED_WEBHOOK"].includes(event?.type)) return new Response(null, { status: 204 });
    const order = event.data?.order?.order_id;
    if (typeof order !== "string" || !orderPattern.test(order)) return new Response("Invalid order", { status: 400 });
    await reconcile(order);
    return new Response(null, { status: 204 });
  } catch {
    return new Response("Could not reconcile payment", { status: 503 });
  }
}
