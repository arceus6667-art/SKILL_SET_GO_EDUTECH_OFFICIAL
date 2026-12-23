import Link from "next/link";
import { ContentPage } from "@/components/content-page";
import { applicationReference,reconcilePayment,cashfreeConfig } from "@/lib/cashfree";
import { gateway } from "@/lib/supabase/server";
import { CashfreeCheckout } from "@/components/cashfree-checkout";
export const dynamic="force-dynamic";
export default async function PaymentReturn(){
 const reference=await applicationReference();let paid=false,message="",sandbox=false;
 if(reference){try{const mode=cashfreeConfig().mode;sandbox=mode==="sandbox";const payment=await gateway("payment_status",{reference,environment:mode});paid=payment.status==="paid";if(!paid && typeof payment.order_id==="string")paid=await reconcilePayment(payment.order_id);}catch(e){message=e instanceof Error?e.message:"Confirmation is pending.";}}
 return <ContentPage label={sandbox?"Sandbox test payment":"Enrollment payment"} title={paid?(sandbox?"Sandbox payment confirmed":"Payment confirmed"):"Check your enrollment payment"} description={paid?(sandbox?"This is a test payment. It does not activate a paid enrollment.":"Your recorded enrollment payment has been verified."):"A return from checkout is not proof of payment. We verify directly with Cashfree."}>{paid?<>{!sandbox && <p>Offer Letters and secure portal access credentials will be issued via email within 24 hours of payment confirmation and profile validation. Completion credentials require successful fulfillment and approval.</p>}<Link className="back-link" href="/login">Continue to sign-in</Link></>:reference?<><p role="status">{message||"Payment is not confirmed yet. If you have been charged, refresh this page or contact support before attempting another payment."}</p><Link className="back-link" href="/payment/return">Refresh payment status</Link><CashfreeCheckout/></>:<p>Open this page in the browser where you applied, or <Link href="/contact">contact support</Link> with your application reference.</p>}</ContentPage>;
}
