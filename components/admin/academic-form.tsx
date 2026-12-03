"use client";
import { createClient } from "@supabase/supabase-js";
import { useActionState, useState, type ReactNode } from "react";
import { academicAction, reserveAcademicFile, type WorkState } from "@/app/admin/academic-actions";
import { academicAccept, academicFileType, fileMatches } from "@/lib/admin/academic-files";
import { Button } from "@/components/ui/button";

export function AcademicForm({op,id,label,children,upload=false,wide=false}:{op:string;id?:string;label:string;children?:ReactNode;upload?:boolean;wide?:boolean}) {
  const [file,setFile]=useState<File|null>(null);
  const [state,action,pending]=useActionState(async (previous:WorkState,form:FormData) => {
    if(file) {
      try {
        const type=academicFileType(file.name);
        if (!type || file.size>10*1024*1024 || !fileMatches(type,new Uint8Array(await file.arrayBuffer()))) return {message:"Choose a supported file up to the configured size limit."};
        const reservation=await reserveAcademicFile(file.name,file.size);
        if (!reservation) return {message:"Upload could not be authorized. Check the file size and your session."};
        const db=createClient(reservation.url,reservation.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
        const response=await db.storage.from("learning-resources").uploadToSignedUrl(reservation.path,reservation.token,new Blob([file],{type}),{contentType:type,upsert:false});
        if (response.error) return {message:"Private storage could not accept the upload."};
        form.set("path",reservation.path);
      } catch { return {message:"Upload failed. Try again."}; }
    }
    const result=await academicAction(previous,form);
    if(result.ok) setFile(null);
    return result;
  },{});
  return <form action={action} className={"admin-form academic-form"+(wide?" academic-wide":"")}>
    <input type="hidden" name="op" value={op}/>{id && <input type="hidden" name="id" value={id}/>}
    {children}
    {upload && <label className="academic-upload">Upload From Your Device<input type="file" accept={academicAccept} onChange={(event)=>setFile(event.currentTarget.files?.[0]??null)} />
       <small>PDF, Word, ZIP, images or datasets · Default limit 10 MB</small></label>}
    <Button type="submit" size="sm" disabled={pending}>{pending?"Saving…":label}</Button>
    {state.message && <p role={state.ok?"status":"alert"}>{state.message}</p>}
  </form>;
}
