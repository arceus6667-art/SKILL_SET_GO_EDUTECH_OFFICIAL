import { NextRequest,NextResponse } from "next/server";
import { validWebhook } from "@/lib/payment-security";
import { reconcilePayment } from "@/lib/cashfree";
export async function POST(request:NextRequest) {
  const raw=await request.text(),secret=process.env.CASHFREE_SECRET_KEY;
  if (!secret || raw.length>100000 || !validWebhook(raw,request.headers.get("x-webhook-timestamp")||"",request.headers.get("x-webhook-signature")||"",secret)) return NextResponse.json({error:"Invalid signature"},{status:401});
  try {const event=JSON.parse(raw);const id=event.data?.order?.order_id;
    if(typeof id!=="string" || !/^ssg_[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ok:true});
    await reconcilePayment(id);return NextResponse.json({ok:true});
  }catch {return NextResponse.json({error:"Confirmation pending"},{status:503});}
}
