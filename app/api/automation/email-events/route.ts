import { createHmac,timingSafeEqual } from "node:crypto";
import { workerCall,workerDb } from "@/lib/automation/worker";
export async function POST(request:Request){
  const db=workerDb(),key=process.env.RESEND_WEBHOOK_SECRET;
  if(!db||!key?.startsWith("whsec_"))return new Response(null,{status:503});
  const id=request.headers.get("svix-id")??"",stamp=request.headers.get("svix-timestamp")??"";
  const offered=request.headers.get("svix-signature")??"";
  const raw=await request.text();
  if(raw.length>128000||!id||!/^\d{10}$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>300)return new Response(null,{status:401});
  const expected=createHmac("sha256",Buffer.from(key.slice(6),"base64")).update(id+"."+stamp+"."+raw).digest();
  const signed=offered.split(" ").some(item=>{
    if(!item.startsWith("v1,"))return false;
    const value=Buffer.from(item.slice(3),"base64");
    return value.length===expected.length&&timingSafeEqual(value,expected);
  });
  if(!signed)return new Response(null,{status:401});
  const event=JSON.parse(raw);
  if(!["email.delivered","email.bounced"].includes(event?.type))return new Response(null,{status:204});
  if(typeof event.data?.email_id!=="string")return new Response(null,{status:400});
  try{await workerCall(db,"mail_event",{event_id:id,provider_id:event.data.email_id,event:event.type.split(".")[1]});}
  catch{return new Response(null,{status:503});}
  return new Response(null,{status:204});
}
