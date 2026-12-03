"use client";

import { useActionState, type ReactNode } from "react";
import { manageRecord } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

export function ManageForm({ operation, id, children, label, variant = "primary" }: {
  operation: string; id?: string; children?: ReactNode; label: string; variant?: "primary" | "outline";
}) {
  const [state, action, pending] = useActionState(manageRecord, {});
  return <form action={action} className="admin-form">
    <input type="hidden" name="operation" value={operation} />
    {id && <input type="hidden" name="id" value={id} />}
    {children}
    <Button type="submit" size="sm" variant={variant} disabled={pending}>{pending ? "Saving…" : label}</Button>
    {state.message && <p role={state.ok ? "status" : "alert"}>{state.message}</p>}
  </form>;
}
