"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authCookie,recoveryCookie } from "@/lib/auth";
import { workerCall,workerDb,verifyAccessToken } from "@/lib/automation/worker";
import { sessionDb } from "@/lib/supabase/server";

export async function activate(_:string,form:FormData):Promise<string>{
  const token=form.get("token");
  const id=typeof token==="string"&&token.length<110?verifyAccessToken(token):null;
  const worker=workerDb(),session=await sessionDb(true);
  if(!id||!worker||!session)return "This account setup link is unavailable.";
  let lease:string|undefined;
  try{
    const existing=await session.auth.getUser();
    if(existing.data.user)return "Sign out of the current account, then reopen the setup link.";
    const claim=await workerCall(worker,"activate",{id});
    lease=claim.lease;
    const link=await worker.auth.admin.generateLink({type:"magiclink",email:claim.email});
    if(link.error||link.data.user?.id!==claim.user)throw new Error("account");
    const verified=await session.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:"email"});
    if(verified.error||verified.data.user?.id!==claim.user){
      if(verified.data.session)await session.auth.signOut({scope:"local"});
      throw new Error("account");
    }
    await workerCall(worker,"activate_finish",{id,lease});
    (await cookies()).set(recoveryCookie,claim.user,authCookie);
  }catch{
    if(lease) {
      await session.auth.signOut({scope:"local"}).catch(()=>undefined);
      await workerCall(worker,"activate_release",{id,lease}).catch(()=>undefined);
    }
    return "This link expired, was already used, or could not be verified. Use Password Recovery or contact Support.";
  }
  redirect("/auth/recovery?reset=1");
}
