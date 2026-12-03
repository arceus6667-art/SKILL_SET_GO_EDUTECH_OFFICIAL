"use client";
import { useActionState } from "react";
import { activate } from "./actions";
import { Button } from "@/components/ui/button";
export function ActivationForm(){
  const [message,action,pending]=useActionState(async(state:string,form:FormData)=>{
    form.set("token",window.location.hash.slice(1));
    return activate(state,form);
  },"");
  return <form action={action}><p>Continue to verify your enrollment and set your password.</p>
  <Button disabled={pending}>{pending?"Verifying…":"Continue to Password Setup"}</Button>{message&&<p role="alert">{message}</p>}</form>;
}
