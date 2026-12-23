// Supabase Edge runtime only. The service key remains in Supabase's managed env.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
Deno.serve(async (request: Request) => {
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  if (request.method !== "POST")
    return reply({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!,
      anon = Deno.env.get("SUPABASE_ANON_KEY")!,
      service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      authorization = request.headers.get("Authorization") ?? "";
    if (!authorization.startsWith("Bearer "))
      return reply({ error: "Staff sign-in required" }, 401);
    const session = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const identity = await session.auth.getUser();
    if (identity.error || !identity.data.user)
      return reply({ error: "Staff sign-in required" }, 401);
    const { application } = await request.json();
    if (
      typeof application !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(application)
    )
      return reply({ error: "Invalid application" }, 400);
    const context = await session.rpc("ssg_internship_provision_context", {
      p_application: application,
    });
    if (context.error || context.data?.status !== "ok")
      return reply(
        {
          error:
            "Current staff MFA, approved application and verified production payment are required.",
        },
        403,
      );
    const admin = createClient(url, service, {
      auth: { persistSession: false },
    });
    let uid = context.data.existing_user;
    let activation = "existing_account";
    if (!uid) {
      const invite = await admin.auth.admin.inviteUserByEmail(
        context.data.email,
        { redirectTo: "https://skillsetgoedu.in/auth/callback" },
      );
      if (invite.error || !invite.data.user)
        return reply(
          {
            error:
              "The activation email could not be sent. Check Supabase email delivery and retry. No password was stored or exposed.",
          },
          503,
        );
      uid = invite.data.user.id;
      activation = "invitation_requested";
    }
    const result = await admin.rpc("ssg_internship_provision_finish", {
      p_actor: identity.data.user.id,
      p_application: application,
      p_user: uid,
    });
    if (result.error || result.data?.status !== "ok")
      return reply(
        {
          error:
            "Account could not be assigned. Retry or review enrollment and identity.",
        },
        409,
      );
    return reply({ ...result.data, activation });
  } catch {
    return reply(
      {
        error:
          "Account setup could not finish. Retry or contact the platform administrator.",
      },
      503,
    );
  }
});
