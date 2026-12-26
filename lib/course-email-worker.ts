import "server-only";
import { publicDb } from "@/lib/supabase/server";
import { createCourseCertificate, type CourseCredential } from "@/lib/certificate-pdf";
import { completionMime, completionSender } from "@/lib/course-completion-email";

type Job = { status: string; claim_token: string; recipient: string; credential: CourseCredential };
export function completionEmailConfigured() {
  return ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "SSG_GATEWAY_SECRET", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"].every(key => Boolean(process.env[key]));
}
async function gmailToken() {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", body: new URLSearchParams({ client_id: process.env.GMAIL_CLIENT_ID!, client_secret: process.env.GMAIL_CLIENT_SECRET!, refresh_token: process.env.GMAIL_REFRESH_TOKEN!, grant_type: "refresh_token" }),
    cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  const data = await response.json();
  if (!response.ok || typeof data.access_token !== "string") throw Error("Gmail authorization needs attention.");
  const identity = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${data.access_token}` }, cache: "no-store", signal: AbortSignal.timeout(10000) });
  const user = await identity.json();
  if (!identity.ok || user.email !== completionSender || user.verified_email !== true) throw Error("Authorize the official noreply Gmail mailbox.");
  return data.access_token as string;
}

export async function deliverCompletionEmails(limit = 3) {
  if (!completionEmailConfigured()) return { status: "not_configured", sent: 0 };
  const db = publicDb();
  if (!db) return { status: "not_configured", sent: 0 };
  // Authenticate before claiming work; configuration errors leave the queue intact.
  let token: string;
  try { token = await gmailToken(); } catch { return { status: "authorization_required", sent: 0 }; }
  let sent = 0;
  for (let i = 0; i < Math.min(10, Math.max(1, limit)); i++) {
    const claimed = await db.rpc("ssg_course_completion_mail", { p_secret: process.env.SSG_GATEWAY_SECRET, p_action: "claim", p_data: {} });
    if (claimed.error) return { status: "queue_unavailable", sent };
    const job = claimed.data as Job;
    if (job.status === "empty") break;
    if (job.status !== "claimed") continue;
    let requestStarted = false;
    try {
      const pdf = await createCourseCertificate(job.credential, "https://skillsetgoedu.in");
      const raw = completionMime(job.credential, job.recipient, pdf);
      requestStarted = true;
      const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw }), cache: "no-store", signal: AbortSignal.timeout(20000),
      });
      // An ambiguous network/provider response is held for reconciliation, never resent blindly.
      if (!response.ok) throw Error("Gmail did not confirm delivery; reconcile before retry.");
      const result = await response.json();
      if (typeof result.id !== "string" || !result.id) throw Error("Gmail message ID was not confirmed.");
      const saved = await db.rpc("ssg_course_completion_mail", { p_secret: process.env.SSG_GATEWAY_SECRET, p_action: "finish", p_data: { document_number: job.credential.document_number, claim_token: job.claim_token, outcome: "sent", message_id: result.id } });
      if (saved.error) return { status: "reconcile_delivery", sent: sent + 1 };
      sent++;
    } catch {
      await db.rpc("ssg_course_completion_mail", { p_secret: process.env.SSG_GATEWAY_SECRET, p_action: "finish", p_data: { document_number: job.credential.document_number, claim_token: job.claim_token, outcome: requestStarted ? "unknown" : "not_sent", error: requestStarted ? "Gmail delivery not confirmed. Reconcile Sent mail before retry." : "Certificate rendering failed before sending. Contact staff." } });
      return { status: requestStarted ? "reconcile_delivery" : "render_failed", sent };
    }
  }
  return { status: "ok", sent };
}
