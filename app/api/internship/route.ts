import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import { internshipAction } from "@/lib/internship-server";
import { sessionDb } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/site-config";
import { accountAccess } from "@/lib/auth";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams;
    const data = await internshipAction(
      q.get("staff") === "1" ? "staff_state" : "state",
      Object.fromEntries(q),
    );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Workspace unavailable. Sign in again or retry." },
      { status: 503 },
    );
  }
}
export async function POST(request: NextRequest) {
  if (
    ![request.nextUrl.origin, new URL(siteUrl).origin].includes(
      request.headers.get("origin") ?? "",
    )
  )
    return NextResponse.json(
      { error: "Request could not be verified." },
      { status: 403 },
    );
  try {
    const input = await request.json();
    if (
      !input ||
      typeof input.action !== "string" ||
      JSON.stringify(input).length > 90000
    )
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    const { action, ...data } = input;
    if (
      ["publish_document", "finish_file", "reserve_file", "complete"].includes(
        action,
      )
    )
      return NextResponse.json(
        { error: "Use the protected file or completion action." },
        { status: 400 },
      );
    let result;
    if (action === "create_student_account") {
      if ((await accountAccess(true)).status !== "admin")
        throw Error("Administrator verification required");
      if (
        typeof data.password !== "string" ||
        data.password.length < 12 ||
        data.password.length > 128 ||
        data.password !== data.confirm ||
        data.authorize !== true
      )
        return NextResponse.json(
          {
            error:
              "Confirm a 12–128 character temporary password and authorize this enrollment.",
          },
          { status: 400 },
        );
      const db = await sessionDb(true);
      const response = await db!.functions.invoke("internship-account-create", {
        body: {
          name: data.name,
          email: data.email,
          student_id: data.student_id,
          batch: data.batch,
          domain: data.domain,
          reason: data.reason,
          authorize: true,
          password: data.password,
        },
      });
      if (response.error || response.data?.status !== "ok")
        return NextResponse.json(
          {
            error:
              response.data?.error ??
              "Account could not be created. Check for an existing account or User ID, or a closed cohort, and retry.",
          },
          { status: 409 },
        );
      result = response.data;
    } else if (action === "provision_account") {
      if ((await accountAccess(true)).status !== "admin")
        throw Error("Administrator verification required");
      const db = await sessionDb(true);
      const response = await db!.functions.invoke("internship-provision", {
        body: { application: data.id },
      });
      if (response.error || response.data?.status !== "ok")
        return NextResponse.json(
          {
            error:
              response.data?.error ??
              "Account provisioning could not finish. Check approved enrollment, verified payment and Supabase email delivery, then retry.",
          },
          { status: 503 },
        );
      result = response.data;
    } else if (action === "legacy_admin") {
      if (
        (await accountAccess(true)).status !== "admin" ||
        ![
          "review-payment",
          "approve",
          "reject",
          "suspend",
          "reactivate",
        ].includes(String(data.operation))
      )
        throw Error("Administrator verification required");
      const db = await sessionDb(true);
      const response = await db!.rpc("ssg_admin_write", {
        p_action: data.operation,
        p_data: data,
      });
      if (response.error) throw Error("Could not save");
      result = response.data;
    } else if (action === "handbook_manage") {
      const db = await sessionDb(true);
      if (
        !db ||
        !["admin", "reviewer"].includes((await accountAccess(true)).status)
      )
        throw Error("Staff verification required");
      const identity = await db.auth.getUser();
      if (
        typeof data.path !== "string" ||
        !data.path.startsWith(identity.data.user!.id + "/")
      )
        throw Error("Upload a new resource first");
      const file = await db.storage
        .from("learning-resources")
        .download(data.path);
      if (file.error) throw Error("Upload unavailable");
      const bytes = Buffer.from(await file.data.arrayBuffer());
      if (
        bytes.length > 10485760 ||
        bytes.subarray(0, 5).toString() !== "%PDF-"
      )
        throw Error("A PDF up to 10 MB is required");
      const response = await db.rpc("ssg_handbook_manage", {
        p_data: {
          ...data,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          byte_size: bytes.length,
        },
      });
      if (response.error) throw Error("Resource could not save");
      result = response.data;
    } else if (action === "curriculum_resource") {
      const db = await sessionDb(true);
      if (!db) throw Error("Sign in again");
      const response = await db.rpc("ssg_curriculum_write", {
        op: "resource",
        v: data,
      });
      if (response.error) throw Error("Resource could not save");
      result = response.data;
    } else if (["profile_save", "ticket", "reply"].includes(action)) {
      const db = await sessionDb(true);
      if (!db)
        return NextResponse.json({ error: "Sign in again." }, { status: 401 });
      if (action === "profile_save") {
        const current = await internshipAction(
          "state",
          { enrollment: data.enrollment },
          true,
        );
        if (current.status !== "ok") throw Error("Access denied");
        if (
          current.documents.some(
            (d: { status: string }) => d.status === "valid",
          ) &&
          data.name !== current.profile.name
        )
          return NextResponse.json(
            {
              error: "Contact staff to correct a name after document issuance.",
            },
            { status: 409 },
          );
      }
      const response = await db.rpc("ssg_student_services", {
        p_enrollment: data.enrollment,
        p_action: action,
        p_data: data,
      });
      if (response.error) throw Error("Could not save");
      result = response.data;
    } else result = await internshipAction(action, data, true);
    if (result.status !== "ok")
      return NextResponse.json(
        { ...result, error: internshipError(result.status, result.field) },
        { status: 409 },
      );
    revalidatePath("/student");
    revalidatePath("/admin/internships");
    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "The update could not be saved. Your entered details are preserved; retry.",
      },
      { status: 400 },
    );
  }
}
function internshipError(status: string, field?: string) {
  const messages: Record<string, string> = {
    denied: "Your account does not have permission for this action.",
    locked: "This version is locked. Ask staff to reopen it for correction.",
    evidence_required:
      "Complete every required task field and mark the task ready.",
    declaration_required:
      "Accept the originality declaration before submitting.",
    late: "The deadline has passed. Ask staff for an extension.",
    configuration_required: "Staff must publish the weekly requirements first.",
    advance_notice: "Choose a meeting time at least 24 hours from now.",
    issue_required: "Describe the issue you encountered.",
    required: "Complete the required field" + (field ? ": " + field : "."),
    invalid_url: "Use a valid https:// link.",
    incomplete_upload: "Finish uploading the required evidence first.",
    reason_required: "Enter a clear review reason or feedback.",
    meeting_details:
      "A confirmed meeting needs a mentor, time and real Google Meet link.",
    existing_submissions:
      "Submitted work exists. Reopen work before changing its requirements.",
    payment_proof_required:
      "Enter the reference for the payment actually completed.",
    new_version_required:
      "Use a new template version; approved versions remain in history.",
    duration_required: "The cohort must cover at least 28 days.",
    full: "All available positions are filled.",
  };
  return (
    messages[status] ??
    "Check the entered details and retry (" + status.replaceAll("_", " ") + ")."
  );
}
