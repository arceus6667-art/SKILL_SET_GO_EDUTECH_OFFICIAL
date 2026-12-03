"use server";

import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { cashfreeConfigured, cashfreeMode, getReceipt, receiptHash, startCheckout } from "@/lib/payments/cashfree";
import { gateway, sessionDb } from "@/lib/supabase/server";

export type CheckoutState = { message?: string; session?: string; mode?: "sandbox" | "production" };
const receiptCookie = "ssg-payment-receipt";
const messages: Record<string, string> = {
  closed: "Registration for this batch or domain is closed.", full: "This batch has no remaining seats.",
  invalid: "Check your registration details and mobile number.", policies: "The policies have changed. Refresh and review them again.",
  conflict: "An application already exists for this batch. Open your original receipt or contact Support.",
  limited: "Too many requests. Wait a minute and try again.",
};

export async function beginCheckout(_: CheckoutState, form: FormData): Promise<CheckoutState> {
  if (!cashfreeConfigured) return { message: "Cashfree checkout is not configured." };
  if (form.get("accepted") !== "yes") return { message: "Accept the three policies before proceeding." };
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const auth = await (await sessionDb())?.auth.getUser();
  const user = auth?.data.user;
  const email = field("email").toLowerCase();
  if (user?.email_confirmed_at && user.identities?.some(identity => identity.provider === "google") && user.email?.toLowerCase() !== email) {
    return { message: "Use the email from your Google sign-in." };
  }
  const jar = await cookies();
  const previousToken = jar.get(receiptCookie)?.value ?? "";
  const previous = await getReceipt(previousToken);
  const token = previous?.email === email && previous.batch === field("batch")
    ? previousToken : randomBytes(32).toString("hex");
  const policies = form.getAll("policy").map(String);
  if (policies.length !== 3 || policies.some((id) => !/^[a-f0-9-]{36}$/i.test(id))) return { message: messages.policies };
  const response = await gateway("begin", { receipt: receiptHash(token), batch: field("batch"), domain: field("domain"),
    name: field("name"), email, linkedin: field("linkedin"), motivation: field("motivation"), phone: field("phone"), policies }, "ssg_paid_intake");
  if (response.status !== "ok") return { message: messages[response.status] ?? "Enrollment is temporarily unavailable." };
  jar.set(receiptCookie, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/register", maxAge: 60 * 60 * 24 * 30 });
  return retryCheckout();
}

export async function retryCheckout(): Promise<CheckoutState> {
  if (!cashfreeConfigured) return { message: "Cashfree checkout is not configured." };
  const token = (await cookies()).get(receiptCookie)?.value ?? "";
  const receipt = await getReceipt(token);
  if (!receipt) return { message: "Your checkout session could not be found." };
  if (receipt.outcome === "paid" || receipt.applicationStatus === "declined") return { message: "This payment can no longer be retried." };
  if (Date.parse(receipt.expiresAt) <= Date.now()) return { message: "This checkout has expired. Contact Support with your application reference." };
  try {
    const order = await startCheckout(receipt, token);
    if (order?.order_status === "ACTIVE" && order.payment_session_id) return { session: order.payment_session_id, mode: cashfreeMode };
    return { message: "Check your payment status before trying again." };
  } catch {
    return { message: "Cashfree could not open checkout. Try again from the payment status page." };
  }
}
