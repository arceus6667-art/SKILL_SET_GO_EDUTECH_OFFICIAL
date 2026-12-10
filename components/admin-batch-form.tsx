"use client";
import { useActionState } from "react";
import { configureBatch } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
function ist(value:unknown){const date=new Date(String(value));return Number.isFinite(date.getTime())?new Date(date.getTime()+330*60000).toISOString().slice(0,16):"";}
export function AdminBatchForm({batch}:{batch:Record<string,unknown>}){
 const [state,action,pending]=useActionState(configureBatch,{message:""});
 return <details className="admin-batch"><summary>Manage {String(batch.code)}</summary><form action={action} className="gateway-form"><input name="id" type="hidden" value={String(batch.id)}/><p>All schedule times are India Standard Time (IST).</p><label>Registration opens<input type="datetime-local" name="opens" required defaultValue={ist(batch.opens_at)}/></label><label>Registration closes<input type="datetime-local" name="closes" required defaultValue={ist(batch.closes_at)}/></label><label>Batch starts<input type="datetime-local" name="starts" required defaultValue={ist(batch.starts_at)}/></label><label>Capacity<input name="capacity" type="number" min="1" max="100000" required defaultValue={Number(batch.capacity)||120}/></label><label className="checkbox-line"><input type="checkbox" name="published" defaultChecked={batch.published===true}/> Published</label><label className="checkbox-line"><input type="checkbox" name="open" defaultChecked={batch.registration_mode==="internal"}/> Enable internal enrollment within these dates</label><Button disabled={pending}>{pending?"Saving…":"Save batch"}</Button><p role="status">{state.message}</p></form></details>;
}
