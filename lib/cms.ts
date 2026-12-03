import "server-only";
import { cache } from "react";
import { publicDb } from "@/lib/supabase/server";
import { publicConfig } from "@/lib/site-config";
const settings=cache(async()=>{
  const db=publicDb();
  if(!db)return new Map<string,unknown>();
  const r=await db.from("platform_settings").select("key,value").in("key",["cms_home","cms_contact","cms_faq","cms_benefits"]);
  return new Map<string,unknown>((r.data??[]).map(row=>[row.key,row.value]));
});
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const string=(v:unknown,max=500)=>typeof v==="string"&&v.trim()?v.trim().slice(0,max):undefined;
const safeUrl=(v:unknown)=>{
  const value=string(v);
  if(!value)return undefined;
  try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:undefined;}catch{return undefined;}
};
export async function homeContent(){
  const values=await settings(),home=record(values.get("cms_home")),registered=record(values.get("cms_benefits")).items;
  const custom=Array.isArray(registered)?registered.slice(0,12).flatMap(v=>{
    const entry=record(v),title=string(entry.title,120),text=string(entry.text),key=string(entry.key,40);
    return title&&text&&key?[{title,text,key}]:[];
  }):null;
  return {label:string(home.label,80),lead:string(home.lead,55),emphasis:string(home.emphasis,55),title:string(home.title,80),
    description:string(home.description),benefits:custom??publicConfig.benefits};
}
export async function contactContent(){
  const s=record((await settings()).get("cms_contact"));
  const email=string(s.email,254);
  return {email:email&&/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email)?email:publicConfig.contactEmail,
    social:publicConfig.social.map(x=>({...x,href:safeUrl(s[x.label.toLowerCase()])??x.href}))};
}
export async function faqContent(){
  const items=record((await settings()).get("cms_faq")).items;
  if(!Array.isArray(items))return null;
  const questions=items.slice(0,30).flatMap(v=>{
    const row=record(v),question=string(row.question,220),answer=string(row.answer,1800);
    return question&&answer?[{question,answer}]:[];
  });
  return questions.length?[{title:"Frequently asked questions",questions}]:null;
}
export async function siteAnnouncements(){
  const db=publicDb();
  if(!db)return [];
  const r=await db.from("announcements").select("id,title,body").is("batch_id",null).order("starts_at",{ascending:false}).limit(3);
  return r.data??[];
}