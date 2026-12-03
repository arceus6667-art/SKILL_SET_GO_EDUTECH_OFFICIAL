"use client";
import { useActionState, type ReactNode } from "react";
import { communityAction } from "@/app/community-actions";
import { Button } from "@/components/ui/button";

export function CommunityForm({op,channel,enrollment,id,label,children}:{op:string;channel?:string;enrollment?:string;id?:string;label:string;children?:ReactNode}) {
  const [state,action,pending]=useActionState(communityAction,{});
  return <form className="community-form" action={action}>
    <input type="hidden" name="op" value={op}/>
    {channel&&<input type="hidden" name="channel" value={channel}/>}
    {enrollment&&<input type="hidden" name="enrollment" value={enrollment}/>}
    {id&&<input type="hidden" name="id" value={id}/>}
    {children}<Button size="sm" disabled={pending}>{pending?"Saving…":label}</Button>
    {state.message&&<p role={state.ok?"status":"alert"}>{state.message}</p>}
  </form>;
}
