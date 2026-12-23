"use server";
import { verifyCourseCredential } from "@/lib/course-verification";

import { emailPattern } from "@/lib/auth";
import { gateway } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { signApplication } from "@/lib/payment-security";

export type PublicState = {
  message: string;
  ok?: boolean;
  reference?: string;
  record?: Record<string, unknown>;
};

const field = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim();
const entity = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const verificationCode = /^[a-z0-9-]{12,96}$/i;

export async function submitApplication(
  _previous: PublicState,
  form: FormData,
): Promise<PublicState> {
  const values = {
    legal_name: field(form, "legal_name"),
    email: field(form, "email").toLowerCase(),
    phone: field(form, "phone"),
    country: field(form, "country"),
    institution: field(form, "institution"),
    degree: field(form, "degree"),
    academic_year: field(form, "academic_year"),
    linkedin: field(form, "linkedin"),
    domain: field(form, "domain"),
    batch: field(form, "batch"),
    policies: form.getAll("policy").map(String),
  };
  if (field(form, "website"))
    return { message: "The application could not be submitted." };
  if (
    [values.legal_name, values.country, values.institution, values.degree].some(
      (v) => v.length < 2 || v.length > 140,
    ) ||
    values.academic_year.length < 1 ||
    values.academic_year.length > 40 ||
    !emailPattern.test(values.email) ||
    values.email.length > 254 ||
    !/^[+\d][\d ()-]{6,22}$/.test(values.phone) ||
    !entity.test(values.domain) ||
    values.domain.length > 100 ||
    !/^[\w/-]{1,64}$/.test(values.batch)
  ) {
    return {
      message:
        "Check your personal details, contact information and programme selection.",
    };
  }
  if (
    values.linkedin &&
    (values.linkedin.length > 250 ||
      !/^https:\/\/(?:[a-z]{2,3}\.|www\.)?linkedin\.com\/in\/[a-z0-9_%/-]+(?:\?[\w%&=.-]+)?$/i.test(
        values.linkedin,
      ))
  ) {
    return { message: "Enter a valid LinkedIn profile URL." };
  }
  if (
    form.get("accepted") !== "yes" ||
    values.policies.length !== 3 ||
    !values.policies.every((id) => uuid.test(id))
  )
    return { message: "Review and accept the current enrollment policies." };
  const result = await gateway("apply", values);
  if (result.status === "ok" && typeof result.reference === "string") {
    (await cookies()).set(
      "ssg-application",
      signApplication(result.reference, process.env.SSG_GATEWAY_SECRET!),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 7 * 86400,
      },
    );
    return {
      message:
        "Your application is saved. Proceed to the secure ₹1,000 enrollment payment below.",
      ok: true,
      reference: result.reference,
    };
  }
  const messages: Record<string, string> = {
    closed: "Registration for this programme and batch is closed.",
    full: "This batch has reached capacity.",
    duplicate:
      "An application could not be submitted for these details. If you already applied, contact support for assistance.",
    policies:
      "The enrollment policies changed. Refresh the page, review the current versions and try again.",
    linkedin: "A LinkedIn profile is required for this enrollment.",
    limited: "Too many attempts. Please wait a minute and retry.",
  };
  return {
    message:
      messages[result.status] ??
      "Registration is temporarily unavailable. Try again later.",
  };
}

export async function submitContact(
  _previous: PublicState,
  form: FormData,
): Promise<PublicState> {
  const values = {
    email: field(form, "email").toLowerCase(),
    subject: field(form, "subject"),
    category: field(form, "category"),
    message: field(form, "message"),
  };
  if (field(form, "website"))
    return { message: "The message could not be submitted." };
  if (
    !emailPattern.test(values.email) ||
    values.email.length > 254 ||
    values.subject.length < 4 ||
    values.subject.length > 140 ||
    values.message.length < 12 ||
    values.message.length > 2500 ||
    !["enrollment", "login", "assignments", "credentials", "other"].includes(
      values.category,
    )
  ) {
    return {
      message:
        "Enter a valid email, select a category and check the length of your subject and message.",
    };
  }
  const result = await gateway("contact", values);
  if (result.status === "ok")
    return { message: "Your message was received.", ok: true };
  return {
    message:
      result.status === "limited"
        ? "Too many messages. Please wait a minute before retrying."
        : "The contact form is temporarily unavailable.",
  };
}

export async function verifyDocument(value: string): Promise<PublicState> {
  if (!verificationCode.test(value))
    return {
      message: "Enter the verification number printed on your document.",
    };
  const course = await verifyCourseCredential(value);
  if (course && ["valid", "revoked"].includes(course.status))
    return {
      message: "Document " + course.status + ".",
      record: course,
      ok: true,
    };
  if (course?.status === "limited")
    return { message: "Too many attempts. Try again in a minute." };
  const result = await gateway("verify", { value });
  if (["valid", "revoked", "expired"].includes(result.status))
    return {
      message: "Document " + result.status + ".",
      record: result,
      ok: true,
    };
  if (result.status === "not_found")
    return { message: "No issued document matched that number." };
  if (result.status === "limited")
    return { message: "Too many attempts. Try again in a minute." };
  return { message: "Document verification is temporarily unavailable." };
}

export async function searchDocument(
  _previous: PublicState,
  form: FormData,
): Promise<PublicState> {
  return verifyDocument(field(form, "number"));
}
