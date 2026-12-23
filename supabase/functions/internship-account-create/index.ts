import {createClient} from "npm:@supabase/supabase-js@2.119.2";
Deno.serve(async(request:Request)=>{
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
  const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authorization=request.headers.get("Authorization")??"";
  const session=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const identity=await session.auth.getUser();if(identity.error||!identity.data.user)return reply({error:"Administrator sign-in required"},401);
  const input=await request.json();
  if(typeof input.password!=="string"||input.password.length<12||input.password.length>128||input.authorize!==true)return reply({error:"A temporary password and enrollment authorization are required"},400);
  const {password,...details}=input;
  const context=await session.rpc("ssg_account_creation_context",{p_data:details});
  if(context.error)return reply({error:"Account setup could not be checked. Retry."},503);
  if(context.data?.status==="complete")return reply({...context.data,status:"ok",activation:"temporary_password"});
  if(context.data?.status!=="ok")return reply({error:context.data?.status==="existing_identity"?"This email already has an account. Use its existing identity or password recovery; creating an account never resets an existing password.":context.data?.status==="duplicate_student_id"?"This User ID is already assigned. Choose another User ID.":context.data?.status==="registration_closed"?"The selected cohort is not open for registration.":"Check account details, a unique User ID and current administrator MFA, then retry."},409);
  const admin=createClient(url,service,{auth:{persistSession:false}});
  let uid=context.data.existing_user;
  if(!uid){
   const created=await admin.auth.admin.createUser({email:context.data.email,password,email_confirm:true,app_metadata:{ssg_manual_job:context.data.job}});
   if(created.error||!created.data.user)return reply({error:"The account could not be created. Check password requirements and whether this email already exists, then retry."},409);
   uid=created.data.user.id;
  }
  const result=await admin.rpc("ssg_account_creation_finish",{p_actor:identity.data.user.id,p_job:context.data.job,p_user:uid});
  if(result.error||result.data?.status!=="ok")return reply({error:"Enrollment could not finish. Retry the same details to resume safely."},409);
  return reply({...result.data,activation:"temporary_password"});
 }catch{return reply({error:"Account setup could not finish. Retry."},503);}
});
