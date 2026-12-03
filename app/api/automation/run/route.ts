import { timingSafeEqual } from "node:crypto";
import { runAutomation,workerDb,emailReady } from "@/lib/automation/worker";

export const maxDuration=60;
export async function GET(request:Request){
  const secret=process.env.CRON_SECRET;
  const sent=Buffer.from(request.headers.get("authorization")??"");
  const expected=Buffer.from("Bearer "+(secret??""));
  if(!secret||secret.length<24||sent.length!==expected.length||!timingSafeEqual(sent,expected))return new Response(null,{status:401});
  const db=workerDb();
  if(db&&emailReady())await db.rpc("ssg_completion_worker",{op:"reminders",v:{}}).abortSignal(AbortSignal.timeout(10000));
  const runs=[];
  for(let i=0;i<3;i++){
    const result=await runAutomation();
    runs.push(result);
    if(!result.configured||result.failed||(!result.mailed&&!result.onboarded&&!result.credential))break;
  }
  return Response.json(runs,{headers:{"Cache-Control":"no-store"}});
}
