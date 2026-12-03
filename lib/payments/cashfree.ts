import "server-only";
import { createHash } from "node:crypto";
import { gateway } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/site-config";

export const cashfreeMode = process.env.CASHFREE_ENV === "production" ? "production" : "sandbox";
const liveDatabaseHost = "lozjezqbbdzpkxmxfjre.supabase.co";
const liveSiteHosts = new Set([
  "skillsetgoedu.in", "www.skillsetgoedu.in", "skill-set-go-edutech-public.vercel.app",
  "skill-set-go-edutech-public-patty2007-aimls-projects.vercel.app",
]);

function httpsOrigin(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

const sandboxDatabase = httpsOrigin(process.env.SUPABASE_URL);
const vercelPreviewHost = process.env.VERCEL_URL;
const sandboxSite = httpsOrigin(process.env.CASHFREE_SANDBOX_SITE_URL ??
  (process.env.VERCEL_ENV === "preview" && vercelPreviewHost ? "https://" + vercelPreviewHost : undefined));
const sandboxRef = process.env.CASHFREE_SANDBOX_PROJECT_REF?.trim();
const sandboxAllowed = process.env.VERCEL_ENV !== "production" && Boolean(
  sandboxRef && /^[a-z0-9]{20}$/.test(sandboxRef) && sandboxDatabase?.hostname === sandboxRef + ".supabase.co" &&
  sandboxDatabase.hostname !== liveDatabaseHost && sandboxSite && !liveSiteHosts.has(sandboxSite.hostname) &&
  sandboxSite.hostname !== process.env.VERCEL_PROJECT_PRODUCTION_URL,
);
const productionAllowed = process.env.VERCEL_ENV !== "preview" && process.env.CASHFREE_ENV === "production";
export const cashfreeConfigured = Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY &&
  (productionAllowed || (process.env.CASHFREE_ENV === "sandbox" && sandboxAllowed)));
const checkoutSite = cashfreeMode === "sandbox" && sandboxSite ? sandboxSite.origin : siteUrl;
export const feeMinor = 50000;
export const orderPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const receiptPattern = /^[a-f0-9]{64}$/;
export const receiptHash = (value: string) => createHash("sha256").update(value).digest("hex");

type CashfreeOrder = { order_id: string; order_status: string; order_amount: number; order_currency: string; payment_session_id: string };
type CashfreePayment = { cf_payment_id: number | string; order_id: string; payment_status: string; payment_amount: number; payment_currency: string };

export type Receipt = {
  status: "ok"; application: string; order: string; expiresAt: string; name: string; email: string; phone: string;
  domain: string; batch: string; outcome: string; paymentReference: string | null; reviewStatus: string; applicationStatus: string;
};

async function call<T>(path: string, body?: Record<string, unknown>, idempotency?: string): Promise<T | null> {
  if (!cashfreeConfigured) throw new Error("Cashfree is not configured.");
  const root = cashfreeMode === "sandbox" ? "https://sandbox.cashfree.com/pg" : "https://api.cashfree.com/pg";
  const headers = {
    "x-client-id": process.env.CASHFREE_APP_ID!,
    "x-client-secret": process.env.CASHFREE_SECRET_KEY!,
    "x-api-version": "2026-01-01",
    "Content-Type": "application/json",
    ...(idempotency && { "x-idempotency-key": idempotency }),
  };
  const response = await fetch(root + path, { method: body ? "POST" : "GET", headers,
    body: body && JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (response.status === 404 && !body) return null;
  if (!response.ok) throw new Error("Cashfree request failed.");
  return response.json() as Promise<T>;
}

export async function startCheckout(receipt: Receipt, accessToken: string) {
  const existing = await call<CashfreeOrder>("/orders/" + receipt.order);
  if (existing) return existing;
  const result = new URL("/register/payment/return", checkoutSite);
  result.searchParams.set("receipt", accessToken);
  return call<CashfreeOrder>("/orders", {
    order_id: receipt.order, order_amount: feeMinor / 100, order_currency: "INR",
    customer_details: { customer_id: receipt.application, customer_name: receipt.name, customer_email: receipt.email, customer_phone: receipt.phone },
    order_expiry_time: receipt.expiresAt,
    order_meta: { return_url: result.toString(), notify_url: new URL("/api/cashfree/webhook", checkoutSite).toString() },
  }, receipt.order);
}

export async function reconcile(orderId: string) {
  const order = await call<CashfreeOrder>("/orders/" + orderId);
  if (!order) return;
  if (order.order_id !== orderId || order.order_currency !== "INR" || Math.round(order.order_amount * 100) !== feeMinor) {
    throw new Error("Unexpected Cashfree order.");
  }
  const attempts = await call<CashfreePayment[]>("/orders/" + orderId + "/payments") ?? [];
  const valid = attempts.filter((item) => item.order_id === orderId && item.payment_currency === "INR" &&
    Math.round(item.payment_amount * 100) === feeMinor && /^\d+$/.test(String(item.cf_payment_id)));
  const success = valid.find((item) => item.payment_status === "SUCCESS");
  const settled = valid.find((item) => ["FAILED", "USER_DROPPED", "CANCELLED"].includes(item.payment_status));
  if (order.order_status === "PAID" && !success) throw new Error("Cashfree payment confirmation pending.");
  const outcome = order.order_status === "PAID" ? "paid" : ["EXPIRED", "TERMINATED"].includes(order.order_status) ? "expired" :
    valid.some((item) => item.payment_status === "PENDING") ? "pending" : settled?.payment_status === "FAILED" ? "failed" :
      settled ? "cancelled" : "pending";
  for (const attempt of valid) {
    if (attempt === settled || !["FAILED", "USER_DROPPED", "CANCELLED"].includes(attempt.payment_status)) continue;
    await record(orderId, attempt.payment_status === "FAILED" ? "failed" : "cancelled", attempt.cf_payment_id);
  }
  await record(orderId, outcome, (outcome === "paid" ? success : settled)?.cf_payment_id);
}

async function record(order: string, outcome: string, providerId?: number | string) {
  const result = await gateway("reconcile", { order, outcome, providerId: providerId && String(providerId), amount: feeMinor, currency: "INR" }, "ssg_paid_intake");
  if (!["ok", "missing"].includes(result.status)) throw new Error("Payment reconciliation is unavailable.");
}

export async function getReceipt(token: string) {
  if (!receiptPattern.test(token)) return null;
  const result = await gateway("receipt", { receipt: receiptHash(token) }, "ssg_paid_intake");
  return result.status === "ok" ? result as Receipt : null;
}
