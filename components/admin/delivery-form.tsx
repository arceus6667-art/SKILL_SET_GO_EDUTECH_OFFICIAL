"use client";
import { useActionState,type ReactNode } from "react";
import { deliveryAction } from "@/app/admin/delivery-actions";
import { Button } from "@/components/ui/button";
export function DeliveryForm({op,id,label,children}:{op:string;id?:string;label:string;children?:ReactNode}){
 const [state,action,pending]=useActionState(deliveryAction,{});
 return <form action={action} className="admin-form academic-form">
 <input name="op" type="hidden" value={op}/>{id&&<input name="id" type="hidden" value={id}/>}
 {children}<Button type="submit" disabled={pending} size="sm">{pending?"Saving…":label}</Button>
 {state.message&&<p role={state.ok?"status":"alert"}>{state.message}</p>}
 </form>;
}
