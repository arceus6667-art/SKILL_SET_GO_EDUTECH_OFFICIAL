"use server";
import { revalidatePath } from "next/cache";
import { uuid } from "@/lib/admin/data";
import { sessionDb } from "@/lib/supabase/server";

export type CommunityState={message?:string;ok?:boolean};
export async function communityAction(_:CommunityState,form:FormData):Promise<CommunityState> {
  const db=await sessionDb();
  if(!db) return {message:"Community is temporarily unavailable."};
  const field=(key:string)=>String(form.get(key)??"").trim();
  const op=field("op");
  if(!["post","report","remove","resolve_report","restrict","lift"].includes(op)) return {message:"Invalid action."};
  const result=await db.rpc("ssg_community",{op,v:{
    enrollment:uuid(field("enrollment")),channel:uuid(field("channel")),id:uuid(field("id")),
    message:field("message").slice(0,2401),until:field("until")?field("until")+"+05:30":null,
  }}).abortSignal(AbortSignal.timeout(12000));
  if(result.data?.status!=="ok") return {message:result.data?.status==="restricted"?"Posting is temporarily restricted.":"The action could not be completed."};
  revalidatePath("/admin/community-management");
  revalidatePath("/student/support");
  return {ok:true,message:op==="post"?"Message posted.":"Changes saved."};
}
