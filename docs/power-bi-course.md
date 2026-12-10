# Power BI course foundation

Course entry: `/courses` and `/courses/power-bi-applied-analytics`.
Student portal: `/courses/power-bi-applied-analytics/portal`.
Staff configuration and evidence review: `/admin/courses` (existing administrator + MFA required).

## Identity and permissions

The existing Google button, Supabase OAuth provider, PKCE exchange, session cookies and sign-out are reused. Course sign-in stores a short-lived HTTP-only return cookie; the callback accepts only the exact internal portal destination. Password, magic-link and internship registration are not offered in this entry flow. Database enrollment also checks a verified Google identity, an OAuth authentication method and account suspension state. Existing authenticated IDs are reused; `(course_id,user_id)` is unique. No profile, internship enrollment or role is created by this course.

Official names are NFC-normalized without ASCII transliteration. Confirmation saves the name only in the course enrollment. Issued course credentials lock name changes; later corrections go to staff through Contact. No auth email or verified identity field is modified.

## Persisted records for the next phases

- `course_configuration`: issuer, program estimate and two editable external catalog entries with provider, duration and destination URL.
- `course_enrollments`: identity, confirmed certificate name, confirmation timestamp and access status.
- `course_evidence`: unique enrollment/slot record for `external_1`, `external_2`, `practical_1`, `practical_2`, `practical_3`. Review statuses: `pending_review`, `changes_requested`, `approved`; staff feedback is separate. Resubmission is allowed only after changes are requested. Reviews compare the submitted file path to prevent stale approvals.
- `course_exam_results`: initially `not_available`. A future trusted server grader must write score, dashboard approval and pass timestamp. A passed record requires at least 23/30 plus dashboard approval. Learners have no write grant.
- `course_credentials`: future issued course document record, including the certificate name snapshot. No issuance implementation is claimed in this phase.
- `course_audit`: enrollment, name confirmation/correction, evidence submission/review and configuration events, readable only by verified administrators.

Progress is derived by `lib/course-model.ts`: one quarter per approved external certificate, one quarter for all three approved practical slots, one quarter for a recorded exam pass. Pending and changes-requested evidence do not count. There is no writable percentage field.

Private PDF evidence uses the `course-evidence` bucket. Files have random paths under the course enrollment ID. Upload requires an active owned enrollment and confirmed name. The server validates PDF type/header and size; download requires the owning learner or verified administrator and uses a short-lived signed attachment URL. No service-role key is required.

## Environment and end-to-end checks

Existing production variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SSG_GATEWAY_SECRET` (the existing sign-in rate limiter). Keep these in local `.env.local` when running locally; do not commit values. Existing payment variables are unrelated.

Google is enabled on the connected live project. Supabase redirect allowlist must include `https://skillsetgoedu.in/auth/callback`; Google OAuth authorized redirect must include `https://lozjezqbbdzpkxmxfjre.supabase.co/auth/v1/callback`. For local OAuth tests add the intended local callback and use a validated `SITE_URL` for that environment. Google consent audience/test-user restrictions must allow the test account.

Automated tests exercise the actual SQL migration in PostgreSQL/PGlite with platform auth/storage schemas represented by fixtures. They cover OAuth-only access, duplicate prevention, Unicode and name correction/issuance lock, private file ownership, staff MFA review, stale review prevention, grade/role write denial and progress calculation. These tests do not substitute for completing a real Google consent screen and browser callback with a test learner.
