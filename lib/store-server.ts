import "server-only";
import { cashfreeConfig, cashfreeRequest } from "@/lib/cashfree";
import { publicDb, sessionDb } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/site-config";
import {
  storeReturnPath,
  validStoreOrder,
  verifiedStoreOrder,
  type StorePurchase,
  type StoreState,
} from "@/lib/store-model";
export async function storeAction(
  action: string,
  data: Record<string, unknown> = {},
  mutable = true,
) {
  const db = await sessionDb(mutable);
  if (!db || !(await db.auth.getUser()).data.user?.email_confirmed_at)
    throw Error("Sign in with Google to open Stores.");
  const result = await db.rpc("ssg_course_store", {
    p_action: action,
    p_data: data,
  });
  if (result.error) throw Error(result.error.message);
  return result.data;
}
export async function getStoreState(): Promise<StoreState | null> {
  try {
    return await storeAction("state", {}, false);
  } catch {
    return null;
  }
}
export async function confirmStoreOrder(id: string, expected?: StorePurchase) {
  if (!validStoreOrder(id)) throw Error("Invalid store order.");
  const order = await cashfreeRequest("/orders/" + id);
  if (!order) return { paid: false, status: "pending" };
  if (
    order.order_id !== id ||
    !Number.isInteger(Number(order.order_amount) * 100) ||
    order.order_currency !== "INR" ||
    (expected && !verifiedStoreOrder(order, id, expected))
  )
    throw Error("Payment details require support review.");
  const paid = order.order_status === "PAID",
    closed = ["EXPIRED", "TERMINATED"].includes(order.order_status);
  if (!paid && !closed) return { paid: false, status: "pending" };
  const db = publicDb();
  if (!db || !process.env.SSG_GATEWAY_SECRET)
    throw Error("Payment verification is unavailable.");
  const recorded = await db.rpc("ssg_store_confirm", {
    p_secret: process.env.SSG_GATEWAY_SECRET,
    p_order: id,
    p_environment: cashfreeConfig().mode,
    p_amount: Math.round(Number(order.order_amount) * 100),
    p_currency: order.order_currency,
    p_paid: paid,
  });
  if (recorded.error)
    throw Error(
      "Payment confirmation is pending. Do not pay again; contact support.",
    );
  return {
    paid: Boolean(recorded.data.paid),
    status: paid ? "paid" : "closed",
  };
}
export async function prepareStoreCheckout(
  input: Record<string, unknown>,
  renew = false,
): Promise<{
  paid?: boolean;
  sessionId?: string;
  orderId?: string;
  mode?: string;
}> {
  const mode = cashfreeConfig().mode;
  const result = await storeAction("prepare", {
    ...input,
    environment: mode,
    pricing_version: "2027-1000",
  });
  if (result.paid) return { paid: true };
  const p = result.purchase as StorePurchase,
    id = String(result.order_id);
  const order =
    (await cashfreeRequest("/orders/" + id)) ||
    (await cashfreeRequest(
      "/orders",
      {
        order_id: id,
        order_amount: p.amount_minor / 100,
        order_currency: "INR",
        customer_details: {
          customer_id: p.enrollment_id,
          customer_name: p.official_name,
          customer_email: p.email,
          customer_phone: p.phone,
        },
        order_meta: {
          return_url: siteUrl + storeReturnPath + "&order_id=" + id,
          notify_url: siteUrl + "/api/courses/store/webhook",
        },
        order_note: "Skill Set Go optional course store: " + p.offer,
      },
      String(result.order_uuid),
    ));
  if (!verifiedStoreOrder(order, id, p))
    throw Error("This order does not match the selected purchase.");
  if (order.order_status === "PAID")
    return { paid: (await confirmStoreOrder(id, p)).paid };
  if (!renew && ["EXPIRED", "TERMINATED"].includes(order.order_status)) {
    await confirmStoreOrder(id, p);
    return prepareStoreCheckout(input, true);
  }
  if (order.order_status !== "ACTIVE" || !order.payment_session_id)
    throw Error("Checkout is unavailable. Try again or contact support.");
  return { sessionId: order.payment_session_id, orderId: id, mode };
}
