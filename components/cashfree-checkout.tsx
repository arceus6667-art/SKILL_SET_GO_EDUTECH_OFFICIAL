"use client";
import { useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
declare global {interface Window {Cashfree?: (options:{mode:string})=>{checkout:(options:{paymentSessionId:string;redirectTarget:string})=>Promise<{error?:{message?:string}}>}}}
export function CashfreeCheckout() {
  const router=useRouter();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function pay(){setBusy(true);setError("");try{
    if(!window.Cashfree)throw new Error("Payment checkout is loading. Please retry in a moment; allow sdk.cashfree.com if your browser blocks it.");
    const r=await fetch("/api/payments/checkout",{method:"POST"});const data=await r.json();if(!r.ok)throw new Error(data.error);
    if(data.paid){router.push("/payment/return");return;}
    const result=await window.Cashfree({mode:data.mode}).checkout({paymentSessionId:data.sessionId,redirectTarget:"_self"});
    if(result?.error)throw new Error(result.error.message||"Checkout was not completed. Please retry.");
  }catch(e){setError(e instanceof Error?e.message:"Unable to open checkout");}finally{setBusy(false);}}
  return <div className="cashfree-checkout"><Script src="https://sdk.cashfree.com/js/v3/cashfree.js" strategy="afterInteractive" onError={()=>setError("Cashfree could not load. Check your connection or browser blocker, then refresh.")}/><p><strong>Total payable: ₹1,000 INR</strong> · One enrollment. All listed benefits included.</p><Button type="button" disabled={busy} onClick={pay}>{busy?"Preparing secure checkout…":"Proceed to pay ₹1,000"}</Button><p role="alert">{error}</p><small>Payment is confirmed on our server. Completing checkout does not bypass profile validation or completion requirements.</small></div>;
}
