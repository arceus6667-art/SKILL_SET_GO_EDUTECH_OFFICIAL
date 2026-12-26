import { randomUUID } from "node:crypto";

export const completionSender = "noreply@skillsetgoedutech.in";
export type CompletionMail = {
  certificate_name: string;
  document_number: string;
  verification_token: string;
  issued_at: string;
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function completionEmail(record: CompletionMail) {
  const origin = "https://skillsetgoedu.in";
  const verify = new URL("/verify", origin);
  verify.searchParams.set("token", record.verification_token);
  const portal = origin + "/courses/power-bi-applied-analytics/portal";
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date(record.issued_at));
  const subject = "Congratulations! Your Power BI Certificate of Completion is here";
  const text = `Congratulations, ${record.certificate_name}!\n\nYou set a goal, put your skills into practice and completed Power BI Applied Analytics. Today, that effort becomes an achievement you can proudly share.\n\nYour official Certificate of Completion from Skill Set Go Edutech is attached to this email.\n\nProgramme: Power BI Applied Analytics\nLearning commitment: 28 Estimated Learning Hours\nCertificate ID: ${record.document_number}\nIssued: ${date}\n\nVerify your certificate: ${verify.href}\nOpen your course portal: ${portal}\n\nSave your certificate, celebrate your progress and consider adding this achievement to your LinkedIn profile or portfolio.\n\nMay this milestone be the beginning of sharper insights, stronger dashboards and new possibilities. Keep learning. Keep building. Keep going.\n\nWith congratulations,\nSkill Set Go Edutech\n\nThis is an automated completion email. For help, visit ${origin}/contact. Public verification shows credential details; it does not disclose your email, grades or submitted work.`;
  const name = escapeHtml(record.certificate_name), id = escapeHtml(record.document_number);
  const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Congratulations on your achievement</title></head><body style="margin:0;background:#F5F7F5;color:#14283F;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden">Your achievement is official. Your Power BI certificate is attached.</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #DCE3DA;border-radius:16px;overflow:hidden"><tr><td style="padding:28px 28px 22px;border-top:7px solid #A7B83E"><p style="margin:0;font-size:18px;font-weight:bold;letter-spacing:2px">SKILL SET GO <span style="font-size:12px">EDUTECH</span></p><p style="margin:30px 0 10px;color:#53633A;font-size:12px;font-weight:bold;letter-spacing:2px">A MILESTONE WORTH CELEBRATING</p><h1 style="margin:0 0 20px;font-family:Georgia,serif;font-size:36px;line-height:1.2">Congratulations,<br>${name}!</h1><p style="font-size:16px;line-height:1.8">You set a goal, put your skills into practice and completed <strong>Power BI Applied Analytics</strong>. Today, that effort becomes an achievement you can proudly share.</p><p style="font-size:16px;line-height:1.8">Your official <strong>Certificate of Completion</strong> from Skill Set Go Edutech is attached to this email.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F7F5;border:1px solid #DCE3DA;border-radius:10px"><tr><td style="padding:20px;font-size:14px;line-height:1.9"><strong>Power BI Applied Analytics</strong><br>28 Estimated Learning Hours<br>Certificate ID: <span style="overflow-wrap:anywhere">${id}</span><br>Issued: ${escapeHtml(date)}</td></tr></table><p style="margin:28px 0"><a href="${escapeHtml(verify.href)}" style="display:inline-block;background:#A7B83E;color:#172214;text-decoration:none;font-weight:bold;border-radius:10px;padding:15px 24px">Verify your certificate →</a></p><p style="font-size:15px;line-height:1.8">Save your certificate, celebrate your progress and consider adding this achievement to your LinkedIn profile or portfolio.</p><p style="font-family:Georgia,serif;font-size:21px;line-height:1.6">May this milestone be the beginning of sharper insights, stronger dashboards and new possibilities.</p><p style="font-size:15px;line-height:1.8"><strong>Keep learning. Keep building. Keep going.</strong><br><br>With congratulations,<br>Skill Set Go Edutech</p><p><a href="${portal}" style="color:#14283F">Open your course portal</a></p></td></tr><tr><td style="padding:20px 28px;background:#14283F;color:#F0F3EE;font-size:12px;line-height:1.8">This is an automated completion email. Need help? <a href="${origin}/contact" style="color:#DDE99B">Contact our team</a>.<br>Public verification shows credential details. Your email, grades and submitted work remain private.</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

const base64 = (value: string | Buffer) => Buffer.from(value).toString("base64").match(/.{1,76}/g)?.join("\r\n") ?? "";
export function completionMime(record: CompletionMail, to: string, pdf: Buffer) {
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(to) || /[\r\n]/.test(to)) throw Error("Invalid recipient.");
  if (!/^SSG-PBI-[A-Z0-9]+$/.test(record.document_number)) throw Error("Invalid credential ID.");
  const mail = completionEmail(record), mixed = "ssg_" + randomUUID(), alt = "ssg_" + randomUUID();
  const body = [
    `From: Skill Set Go Edutech <${completionSender}>`, `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(mail.subject).toString("base64")}?=`,
    `Message-ID: <completion.${record.document_number}@skillsetgoedutech.in>`,
    `Date: ${new Date().toUTCString()}`, "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${mixed}"`, "",
    `--${mixed}`, `Content-Type: multipart/alternative; boundary="${alt}"`, "",
    ...([ ["text/plain", mail.text], ["text/html", mail.html] ].flatMap(([type, value]) => [`--${alt}`, `Content-Type: ${type}; charset=UTF-8`, "Content-Transfer-Encoding: base64", "", base64(value)])),
    `--${alt}--`, `--${mixed}`, `Content-Type: application/pdf; name="${record.document_number}.pdf"`,
    `Content-Disposition: attachment; filename="${record.document_number}.pdf"`, "Content-Transfer-Encoding: base64", "", base64(pdf), `--${mixed}--`, "",
  ].join("\r\n");
  return Buffer.from(body).toString("base64url");
}
