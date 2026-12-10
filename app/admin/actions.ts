"use server";
import { revalidatePath } from "next/cache";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
export async function configureBatch(_previous:{message:string},form:FormData) {
 if((await accountAccess(true)).status!=="admin")return {message:"Administrator access and an authenticator check are required."};
 const get=(key:string)=>String(form.get(key)||"").trim();
 const capacity=Number(get("capacity"));
 if(!/^[0-9a-f-]{36}$/i.test(get("id")) || !Number.isInteger(capacity) || capacity<1 || capacity>100000)return {message:"Enter a valid capacity."};
 const dates=[get("opens"),get("closes"),get("starts")].map(value=>Date.parse(value+"+05:30"));
 if(dates.some(value=>!Number.isFinite(value)) || dates[0]>=dates[1] || dates[1]>dates[2])return {message:"Registration must open before it closes, and close by the batch start. Times use India Standard Time."};
 const db=await sessionDb(true);
 const {data,error}=await db!.rpc("ssg_admin_write",{p_action:"configure-batch",p_data:{id:get("id"),capacity,opens:new Date(dates[0]).toISOString(),closes:new Date(dates[1]).toISOString(),starts:new Date(dates[2]).toISOString(),published:form.has("published")?"yes":"no",open:form.has("open")?"yes":"no"}});
 if(error || data?.status!=="ok")return {message:"The batch could not be updated. Check your permissions and try again."};
 for(const path of ["/admin","/","/internships","/register"])revalidatePath(path);
 return {message:"Batch updated. Enrollment availability now follows the saved schedule."};
}
