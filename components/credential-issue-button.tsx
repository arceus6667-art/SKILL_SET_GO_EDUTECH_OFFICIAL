"use client";
import { useActionState } from "react";
import { requestCourseCredential } from "@/app/courses/credential-actions";
import { Button } from "@/components/ui/button";
export function CredentialIssueButton() {
  const [state, action, pending] = useActionState(requestCourseCredential, {
    message: "",
  });
  return (
    <form action={action}>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Checking requirements…" : "Check certificate eligibility"}
      </Button>
      <p role="status">{state.message}</p>
    </form>
  );
}
