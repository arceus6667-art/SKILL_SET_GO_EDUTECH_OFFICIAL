import Link from "next/link";
import { Download, ExternalLink, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StudentShell } from "@/components/student/shell";
import { RefreshWorkspace } from "@/components/student/controls";
import { ProfileForm, SupportForm } from "@/components/student/service-forms";
import { dayLabel, deadlineLabel } from "@/lib/student/calendar";
import type { StudentContext } from "@/lib/student/data";
import { certificationData, profileData, supportData, type Entitlement } from "@/lib/student/services";
import { credentialLabels, credentialStatus, paymentAmount, supportStatuses, type CredentialKind, type DocumentRecord, type Progress } from "@/lib/student/service-format";
import { studentHref } from "@/lib/student/routes";

const primary: CredentialKind[] = ["offer_letter", "certificate_of_completion", "letter_of_recommendation"];
const extra: CredentialKind[] = ["experience_letter", "student_id_card"];
const sourceLabels: Record<string, string> = { enrollment: "Included with enrollment", purchase: "Purchase entitlement", legacy: "Historical entitlement", staff: "Granted by Academy Staff" };
const paymentStatuses: Record<string, string> = { pending: "Pending", paid: "Paid", failed: "Failed", refunded: "Refunded" };

function DocumentCard({ kind, entitlement, document, progress, enrollment }: { kind: CredentialKind; entitlement?: Entitlement; document?: DocumentRecord; progress: Progress; enrollment: string }) {
  const labels = credentialLabels[kind];
  const state = credentialStatus(kind, entitlement?.status === "granted", progress, document);
  const source = entitlement?.status === "granted" ? sourceLabels[entitlement.source] ?? "Entitlement recorded" : document ? "Existing credential" : entitlement?.status === "revoked" ? "Entitlement revoked" : "Entitlement not recorded";
  return <section className="credential-document">
    <p className="credential-source">{source}</p><h3>{labels.title}</h3>
    <p className="credential-state">{state.title}</p><p className="student-muted">{state.description}</p>
    {document && <time className="student-muted" dateTime={document.issued}>Issued {dayLabel(document.issued, true)}</time>}
    {(document?.downloadable || (document?.token && labels.verify)) && <div className="credential-actions">
      {document?.downloadable && <Button asChild size="sm" variant="outline"><a href={"/student/documents/" + document.id + "?enrollment=" + enrollment}><Download size={15} aria-hidden="true" />{labels.download}</a></Button>}
      {document?.token && labels.verify && <Link href={"/verify?token=" + encodeURIComponent(document.token)}><ExternalLink size={14} aria-hidden="true" />{labels.verify}</Link>}
    </div>}
  </section>;
}

export async function CertificationView({ context }: { context: StudentContext }) {
  const { enrollment } = context;
  const data = await certificationData(context);
  const { progress, documents, entitlements, payments } = data;
  const kinds = [...primary, ...extra.filter((kind) => documents.some((record) => record.kind === kind) || entitlements.some((item) => item.document_type === kind && item.status === "granted"))];
  const recorded = entitlements.filter((item) => item.status === "granted");
  const history = payments.length > 0 || entitlements.some((item) => item.source === "purchase" || item.source === "legacy");
  const meet = credentialStatus("certificate_of_completion", true, progress);
  return <StudentShell context={context} section="certification">
    <Card className="student-card service-card">
      <h2>Your internship documents</h2>
      <p className="student-muted">{progress.required ? progress.submitted + "/" + progress.required + " weeks submitted · " + progress.assessed + "/" + progress.required + " assessed" : "No required weeks have been published."}</p>
      <aside className="credential-eligibility" aria-labelledby="completion-eligibility">
        <h3 id="completion-eligibility"><ShieldCheck size={18} aria-hidden="true" />Completion eligibility</h3>
        <p>{recorded.length ? "Recorded entitlements: " + recorded.map((item) => credentialLabels[item.document_type].title).join(", ") + ". No additional purchase is required for those entitlements." : "Document entitlements appear here once recorded for your enrollment. Existing issued documents stay in your record."}</p>
        <p>Completion credentials require all mandatory assignments, applicable assessments, the configured passing mark, and authorized staff approval.</p>
        <p><strong>{meet.title}.</strong> {meet.description}{progress.threshold !== null && <> Passing mark per mandatory assignment: {progress.threshold}%.</>}</p>
        <p>Registered email <strong>{data.email}</strong></p>
      </aside>
      {history && <details className="learning-accordion credential-history">
        <summary>Historical payments and purchases</summary>
        <div><ul>
          {payments.map((payment) => <li key={payment.id}><strong>{paymentAmount(payment.amount_minor, payment.currency)} · {paymentStatuses[payment.status] ?? payment.status}</strong>
            <p>{enrollment.domain.title} · {deadlineLabel(payment.created_at)}</p>
            <p>{entitlements.filter((item) => item.payment_id === payment.id).map((item) => credentialLabels[item.document_type].title + " (" + item.status + ")").join(", ") || "No linked document entitlement is recorded."}</p>
          </li>)}
          {entitlements.filter((item) => (item.source === "purchase" || item.source === "legacy") && !payments.some((payment) => payment.id === item.payment_id)).map((item) => <li key={item.id}><strong>{credentialLabels[item.document_type].title}</strong><p>{sourceLabels[item.source]} · {item.status} · {deadlineLabel(item.granted_at)}</p></li>)}
        </ul></div>
      </details>}
      <div className="credential-grid">{kinds.map((kind) => {
        const versions = documents.filter((document) => document.kind === kind);
        return <DocumentCard key={kind} kind={kind} entitlement={entitlements.find((item) => item.document_type === kind)}
          document={versions.find((document) => document.validity === "valid" && document.downloadable) ?? versions.find((document) => document.validity === "valid") ?? versions[0]} progress={progress} enrollment={enrollment.id} />;
      })}</div>
    </Card>
  </StudentShell>;
}

export async function SupportView({ context, requestedPage }: { context: StudentContext; requestedPage?: string }) {
  const page = requestedPage && /^\d{1,4}$/.test(requestedPage) ? Math.max(1, Number(requestedPage)) : 1;
  const enrollment = context.enrollment.id;
  const { tickets, pages } = await supportData(context, page);
  const href = (number: number) => studentHref("support", enrollment) + "&page=" + number;
  return <StudentShell context={context} section="support">
    <Card className="student-card service-card">
      <h2>Support &amp; Replies</h2>
      <p className="student-muted">Send a request and read academy replies here. Your conversations are private.</p>
      <div className="support-reload"><RefreshWorkspace label="Refresh Replies" /> <Link href={studentHref("support",enrollment)+"&view=community"} className="button button-outline button-sm">Student Community</Link></div>
      <SupportForm enrollment={enrollment} />
      <div className="support-history">
        <h3>My requests</h3>
        {tickets.length === 0 && <p className="student-muted">{page > 1 ? "No requests on this page." : "No support requests yet."}</p>}
        {tickets.map((ticket) => <details className="learning-accordion support-thread" key={ticket.id}>
          <summary>{ticket.subject} <span>{supportStatuses[ticket.status] ?? ticket.status}</span></summary>
          <div><p className="student-muted">Ticket {ticket.reference}</p>
            <ol className="support-messages">
              <li><div><strong>You</strong><time dateTime={ticket.created_at}>{deadlineLabel(ticket.created_at)}</time></div><p>{ticket.message}</p></li>
              {ticket.replies.map((reply) => <li key={reply.id}><div><strong>{reply.author_role === "staff" ? "Academy support" : "You"}</strong><time dateTime={reply.created_at}>{deadlineLabel(reply.created_at)}</time></div><p>{reply.body}</p></li>)}
            </ol>
            {["open", "in_progress", "awaiting_student"].includes(ticket.status) && <SupportForm enrollment={enrollment} ticket={ticket.id} />}
          </div>
        </details>)}
        {(page > 1 || page < pages) && <nav className="support-pages" aria-label="Support history pages">
          {page > 1 && <Link href={href(page > pages ? pages : page - 1)}>Newer requests</Link>}
          {page < pages && <Link href={href(page + 1)}>Older requests</Link>}
        </nav>}
      </div>
    </Card>
  </StudentShell>;
}

export async function ProfileView({ context }: { context: StudentContext }) {
  const profile = await profileData(context);
  return <StudentShell context={context} section="profile">
    <Card className="student-card service-card">
      <div className="profile-identity"><h2>{profile.name}</h2>
        <p className="student-muted">{profile.email} · {profile.studentId ? "Student ID: " + profile.studentId : "Student ID has not been assigned."}</p>
        <p className="student-muted">To correct the legal name on a credential, contact <Link href={studentHref("support", context.enrollment.id)}>academy support</Link>.</p>
      </div>
      <ProfileForm enrollment={context.enrollment.id} profile={profile} batch={context.enrollment.batch.code} start={profile.startDate ? dayLabel(profile.startDate, true) : "Awaiting assignment"} />
    </Card>
  </StudentShell>;
}
