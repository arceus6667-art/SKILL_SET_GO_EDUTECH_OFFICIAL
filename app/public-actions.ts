"use server";

import { emailPattern } from "@/lib/auth";
import { gateway } from "@/lib/supabase/server";

export type PublicState = { message: string; ok?: boolean; reference?: string; record?: Record<string, unknown> };

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const verificationCode = /^[a-z0-9-]{12,96}$/i;

export async function submitContact(_previous: PublicState, form: FormData): Promise<PublicState> {
  const values = { email: field(form, "email").toLowerCase(), subject: field(form, "subject"), category: field(form, "category"), message: field(form, "message") };
  if (field(form, "website")) return { message: "The message could not be submitted." };
  if (!emailPattern.test(values.email) || values.email.length > 254 || values.subject.length < 4 || values.subject.length > 140
    || values.message.length < 12 || values.message.length > 2500 || !["enrollment", "login", "assignments", "credentials", "other"].includes(values.category)) {
    return { message: "Enter a valid email, select a category and check the length of your subject and message." };
  }
  const result = await gateway("contact", values);
  if (result.status === "ok") return { message: "Your message was received.", ok: true };
  return { message: result.status === "limited" ? "Too many messages. Please wait a minute before retrying." : "The contact form is temporarily unavailable." };
}

export async function verifyDocument(value: string): Promise<PublicState> {
  if (!verificationCode.test(value)) return { message: "Enter the verification number printed on your document." };
  const result = await gateway("verify", { value });
  if (["valid", "revoked", "expired"].includes(result.status)) return { message: "Document " + result.status + ".", record: result, ok: true };
  if (result.status === "not_found") return { message: "No issued document matched that number." };
  if (result.status === "limited") return { message: "Too many attempts. Try again in a minute." };
  return { message: "Document verification is temporarily unavailable." };
}

export async function searchDocument(_previous: PublicState, form: FormData): Promise<PublicState> {
  return verifyDocument(field(form, "number"));
}
