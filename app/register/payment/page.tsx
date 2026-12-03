import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ContentPage } from "@/components/content-page";
import { RefreshWorkspace } from "@/components/student/controls";
import { RetryPayment } from "@/components/paid-enrollment";
import { Button } from "@/components/ui/button";
import { cashfreeConfigured, getReceipt, reconcile } from "@/lib/payments/cashfree";
import "../paid.css";

export const metadata: Metadata = { title: "Enrollment payment", robots: { index: false, follow: false } };

export default async function PaymentPage() {
  const token = (await cookies()).get("ssg-payment-receipt")?.value ?? "";
  let receipt = await getReceipt(token);
  if (receipt && receipt.outcome !== "paid" && cashfreeConfigured) {
    try { await reconcile(receipt.order); receipt = await getReceipt(token) ?? receipt; }
    catch { /* Preserve the last verified state when the provider is unavailable. */ }
  }
  const paid = receipt?.outcome === "paid";
  const titles: Record<string, string> = { paid: "Payment Successful!", pending: "Payment Pending", failed: "Payment Failed", cancelled: "Payment Cancelled", expired: "Payment Session Expired" };
  return <ContentPage label="Skill Set Go Edutech" title={receipt ? titles[receipt.outcome] ?? "Payment Pending" : "Enrollment payment"}>
    {!receipt ? <p>{cashfreeConfigured ? "No payment receipt is available in this browser." : "Cashfree checkout · Not Configured"}</p> : <div className="paid-receipt">
      {paid ? <>
        <p>Thank you for registering with Skill Set Go Edutech.</p>
        {receipt.applicationStatus === "reviewing" && <p>Your payment has been received and is awaiting final enrollment verification. After approval, sign in with the same Google account to get your User ID and choose your password.</p>}
        <p><Link href="/auth/student-credentials">Check approval and get your Student ID</Link></p>
      </> : <p>We are waiting for a successful payment confirmation from Cashfree. Check your status before making a new payment.</p>}
      <dl className="grid sm:grid-cols-2 gap-3">{Object.entries({
        "Application reference": receipt.application, "Student name": receipt.name, "Internship domain": receipt.domain,
        [paid ? "Amount paid" : "Enrollment fee"]: "₹500 INR", "Payment reference": receipt.paymentReference ?? receipt.order,
        "Enrollment verification": receipt.applicationStatus === "reviewing" ? "Awaiting review" : receipt.applicationStatus,
      }).map(([label, value]) => <div key={label}><dt className="font-semibold">{label}</dt><dd>{value}</dd></div>)}</dl>
      {!paid && <div className="flex flex-wrap gap-2"><RefreshWorkspace label="Refresh payment status" />
        {cashfreeConfigured && receipt.outcome !== "expired" && <RetryPayment />}</div>}
    </div>}
    <div className="flex flex-wrap gap-2"><Button asChild><Link href="/">Return to Homepage</Link></Button><Button asChild variant="outline"><Link href="/contact">Contact Support</Link></Button></div>
  </ContentPage>;
}
