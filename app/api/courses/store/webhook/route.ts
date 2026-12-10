import { NextRequest, NextResponse } from "next/server";
import { validWebhook } from "@/lib/payment-security";
import { validStoreOrder } from "@/lib/store-model";
import { confirmStoreOrder } from "@/lib/store-server";
export async function POST(request: NextRequest) {
  const raw = await request.text(),
    secret = process.env.CASHFREE_SECRET_KEY;
  if (
    !secret ||
    raw.length > 100000 ||
    !validWebhook(
      raw,
      request.headers.get("x-webhook-timestamp") || "",
      request.headers.get("x-webhook-signature") || "",
      secret,
    )
  )
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  try {
    const id = JSON.parse(raw).data?.order?.order_id;
    if (validStoreOrder(id)) await confirmStoreOrder(id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Confirmation pending" },
      { status: 503 },
    );
  }
}
