# Internship execution release checklist and evidence

The existing stack and stable domain IDs are preserved. Power BI registration, academic progress, exams, store purchases and credentials remain separate from the internship workflow.

## Implemented

- Responsive allotted-account student workspace, immediate section switching, saved drafts, status refresh and shared theme/sign-out.
- Four weekly primary submission groups, task-specific evidence requirements, immutable submitted versions, originality declaration, private uploads and authorized reviewer decisions/history.
- Distinct external credential versions and human verification; three verified credentials required. Uploading never grants approval.
- Server completion rules: four approved weeks with required evidence, three verified credentials, no outstanding revisions, 28 days, cohort completion, global 1 February 2027 restriction and optional administrative clearance.
- Administrator-approved immutable template versions and signatories; retry-safe generation of three private PDFs with unique IDs and verification QR. Corrections revoke historical documents and reserve a new generation.
- Mentorship requests with server-enforced 24-hour notice, staff mentor assignment and manual real Google Meet links.
- Voluntary contribution applications, selection, assignments, submission, review and compensation reference tracking. Optional work never changes academic eligibility.
- Admin intake/payment review, account provisioning, students, domains/cohorts, curriculum, private resources, review queues, meetings, contributions, templates and audit events.
- New internship checkout amount 100000 paise, including new optional course-store internship orders. Historical completed ₹500/₹400 records remain unchanged. Old cached checkout clients must refresh before reserving new-price orders.
- Supabase-managed account activation; no plaintext passwords or browser-exposed service key. Staff MFA plus verified payment and enrollment approval are required to provision an allotted ID.

## Validation

Isolated Postgres tests exercise all four weeks, required evidence, declaration, drafts, duplicate finals, revisions, stale reviews, current approvals, ownership/RLS, private file reservations, three credential decisions, global date restriction, future eligibility, document idempotency/correction, public minimal verification, meeting notice, contribution states and provisioning permissions. Pricing tests exercise the new fixed amount and retained historical paid amounts. Existing course regression tests remain in the full suite.

Browser QA uses real product components and SQL with fictional accounts on a loopback-only server. Verified draft save, submitted state after reload, staff review, student progress update, 390px mobile layout and dark mode without horizontal overflow. It does not claim a real Google login, live email delivery or a real Cashfree transaction.

Three PDFs were rendered and visually inspected. Completion is landscape; LoA and LOR are portrait. Unicode names render through the existing embedded fonts. PDFs have one page each and deterministic bytes for safe retries.

## Required before opening the next cohort

1. Confirm the January 2027 draft's registration dates, completion date and weekly requirements. The requested start/weekly dates are preserved in a separate unpublished roadmap. The pre-existing December cohort has no completion date; its dates were not overwritten.
2. Review/publish the 48 draft weekly groups across the 12 domains. Add approved external credential options and learning resources; the supplied PDF contains no actual credential catalog links.
3. Approve all three final document template bodies and actual authorized signatories. No production template, signature or recommendation was invented.
4. Confirm Supabase Auth email delivery and the existing callback/recovery redirect allowlist. Activation-email delivery and real password setup need an authorized test mailbox; no real applicant was emailed during QA.
5. Supply genuine Cashfree sandbox credentials for provider checkout, webhook, cancellation and mobile popup tests. Production credentials cannot be used as sandbox credentials. Local tests verify payment validation and recorded amounts, not a provider transaction.

Google Meet scheduling is a working manual-link workflow; no Calendar integration is claimed. File rules validate format, size and private delivery; an external malware-scanning service is not configured. Existing project-wide Supabase advisor warnings are recorded separately during release verification.
