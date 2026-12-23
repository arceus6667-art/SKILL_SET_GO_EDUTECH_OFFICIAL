import "server-only";
import { cookies } from "next/headers";
import { gateway, publicDb } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/site-config";
import { readApplication } from "@/lib/payment-security";

export function cashfreeConfig() {
  const env = process.env.CASHFREE_ENV?.trim().toLowerCase();
  const mode =
    env === "production" || env === "live"
      ? "production"
      : env === "sandbox" || env === "test"
        ? "sandbox"
        : null;
  if (!mode || !process.env.CASHFREE_APP_ID || !process.env.CASHFREE_SECRET_KEY)
    throw new Error(
      "Payment setup is incomplete. Please contact support before paying.",
    );
  if (mode === "sandbox" && process.env.CASHFREE_SECRET_KEY.includes("_prod_"))
    throw new Error("Sandbox checkout requires Cashfree sandbox credentials.");
  return {
    mode,
    base:
      mode === "production"
        ? "https://api.cashfree.com/pg"
        : "https://sandbox.cashfree.com/pg",
  } as const;
}
export async function cashfreeRequest(
  path: string,
  body?: object,
  idempotency?: string,
) {
  const config = cashfreeConfig();
  const response = await fetch(config.base + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: {
      "Content-Type": "application/json",
      "x-api-version": "2025-01-01",
      "x-client-id": process.env.CASHFREE_APP_ID!,
      "x-client-secret": process.env.CASHFREE_SECRET_KEY!,
      ...(idempotency ? { "x-idempotency-key": idempotency } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!body && response.status === 404) return null;
  if (!response.ok) {
    console.error("Cashfree request failed", { status: response.status });
    throw new Error(
      "Cashfree checkout is temporarily unavailable. Your application is saved; please retry or contact support.",
    );
  }
  return response.json();
}
const provider = cashfreeRequest;
export async function applicationReference() {
  const secret = process.env.SSG_GATEWAY_SECRET;
  return secret
    ? readApplication(
        (await cookies()).get("ssg-application")?.value || "",
        secret,
      )
    : null;
}
export async function prepareCheckout(
  renewed = false,
): Promise<{ paid?: boolean; sessionId?: string; mode?: string }> {
  const reference = await applicationReference();
  if (!reference)
    throw new Error(
      "Submit your application before proceeding to payment. Use the same browser to resume checkout.",
    );
  const config = cashfreeConfig();
  const payment = await gateway("payment_prepare", {
    reference,
    environment: config.mode,
    pricing_version: "2027-1000",
  });
  if (payment.status === "paid") return { paid: true };
  if (payment.status !== "ok")
    throw new Error(
      "Unable to prepare this application for payment. Please contact support with your application reference.",
    );
  const orderId = String(payment.order_id);
  const order =
    (await provider("/orders/" + orderId)) ||
    (await provider(
      "/orders",
      {
        order_id: orderId,
        order_amount: Number(payment.amount_minor) / 100,
        order_currency: "INR",
        customer_details: {
          customer_id: String(payment.application_id),
          customer_name: payment.name,
          customer_email: payment.email,
          customer_phone: payment.phone,
        },
        order_meta: {
          return_url: siteUrl + "/payment/return?order_id=" + orderId,
          notify_url: siteUrl + "/api/payments/webhook",
        },
        order_note: "Skill Set Go internship enrollment",
      },
      String(payment.payment_id),
    ));
  if (order.order_status === "PAID")
    return { paid: await reconcilePayment(orderId) };
  if (!renewed && ["EXPIRED", "TERMINATED"].includes(order.order_status)) {
    const expired = await gateway("payment_expire", {
      order_id: orderId,
      environment: config.mode,
    });
    if (expired.status === "ok") return prepareCheckout(true);
  }
  if (!order.payment_session_id || order.order_status !== "ACTIVE")
    throw new Error(
      "This checkout session has expired. Contact support to renew your payment order.",
    );
  return { sessionId: String(order.payment_session_id), mode: config.mode };
}
export async function reconcilePayment(orderId: string) {
  if (!/^ssg_[0-9a-f-]{36}$/.test(orderId))
    throw new Error("Invalid payment reference.");
  const order = await provider("/orders/" + orderId);
  if (!order || order.order_status !== "PAID") return false;
  const expected = await publicDb()?.rpc("ssg_internship_payment_expected", {
    p_secret: process.env.SSG_GATEWAY_SECRET,
    p_order: orderId,
    p_environment: cashfreeConfig().mode,
  });
  if (
    expected?.error ||
    expected?.data?.status !== "ok" ||
    Number(order.order_amount) * 100 !== Number(expected.data.amount_minor) ||
    order.order_currency !== expected.data.currency ||
    order.order_id !== orderId
  )
    throw new Error("Payment details need support review.");
  const recorded = await gateway("payment_confirm", {
    order_id: orderId,
    environment: cashfreeConfig().mode,
  });
  if (recorded.status !== "paid")
    throw new Error(
      "Payment received; confirmation is pending. Please contact support before paying again.",
    );
  return true;
}
