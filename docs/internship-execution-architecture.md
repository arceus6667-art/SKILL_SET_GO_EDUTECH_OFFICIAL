# Internship execution upgrade

## Inspected baseline

Next.js App Router, Supabase SSR Auth/Postgres/private Storage, Cashfree and Vercel remain in place. `/student` renders a coming-soon boundary. Supabase already has enrollments, weekly_modules, assignments, submissions, submission_files/reviews, issued_documents, notifications, resources, support and staff RPCs. Reuse these; keep Power BI enrollment, grading, certificates and optional purchases separate.

Production inspection found 12 stable domain IDs, no internship enrollments/submissions, and one December 2026 cohort with no completion date. January 2027 is absent. Do not replace December dates. Create January as an unpublished draft with the requested roadmap; staff must verify registration dates and curriculum before publishing. Missing completion dates must block final documents.

## Execution architecture

- Existing Supabase identity and allotted-ID login; active student enrollment required for every internship action. Existing staff MFA and roles retained.
- Existing weekly_modules/assignments represent four weekly groups and one primary assignment per group. Task requirements live with that weekly assignment; versions remain in existing submissions and reviewer decisions in submission_reviews. No conversion or deletion of historical submissions.
- Add distinct external credential options/versions, protected evidence reservations, mentorship requests, voluntary contribution opportunities/applications, approved document templates and completion applications where no compatible entity exists.
- One authenticated RPC boundary validates ownership, task configuration, transitions, dates and reviewer permissions. Private storage URLs expire; files never grant academic approval.
- Server eligibility requires four approved current weeks, three distinct verified credentials, active enrollment/profile, all mandatory evidence, no revisions, full 28 days, cohort completion and the global 1 February 2027 gate. Contributions and purchases do not affect eligibility.
- Three final document records reuse issued_documents and public verification. Template/signatory approval is required; no fabricated signatures or exceptional endorsements. Retries reuse reserved identifiers and PDFs.
- New internship orders cost 100000 paise server-side. Historical orders keep their recorded amounts; existing paid enrollments are not charged again. Optional course internship purchases follow the new universal price for new orders.

## Release controls

Non-destructive migrations, isolated SQL workflow tests, existing academic regressions, lint/type/build, mobile browser checks, then explicit migration/code/deployment verification. No test payments, notifications or credentials for real students. No claim of live Cashfree sandbox or Google Meet automation without verification.
