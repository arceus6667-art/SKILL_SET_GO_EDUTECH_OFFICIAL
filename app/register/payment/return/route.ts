import { NextRequest, NextResponse } from "next/server";
import { getReceipt, receiptPattern } from "@/lib/payments/cashfree";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("receipt");
  const response = NextResponse.redirect(new URL("/register/payment", request.url), 303);
  if (token && receiptPattern.test(token) && await getReceipt(token)) response.cookies.set("ssg-payment-receipt", token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/register", maxAge: 60 * 60 * 24 * 30,
  });
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("Cache-Control", "no-store");
  return response;
}
