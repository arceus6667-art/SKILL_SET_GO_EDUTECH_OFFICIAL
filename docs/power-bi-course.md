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

## Prompt 2: assignments and review

External evidence accepts PDF, PNG and JPEG up to 10 MB. Each practical accepts a separate standard, unencrypted `.pbix` up to 50 MB. Uploads go directly to private Supabase Storage through a server-authorized, non-overwriting signed URL, with browser upload progress. They do not pass through the host’s request-size-limited application endpoint. A server endpoint checks the stored file header, and a database finalizer verifies ownership, reservation, stored MIME/size and the existing gateway server secret before recording a pending submission. File signatures confirm the container format, not the correctness of a Power BI report; the reviewer must open and assess the file.

`course_submission_versions` preserves immutable file and task metadata for every version. `course_evidence.current_version_id` identifies the only version that counts toward progress. `course_reviews` appends reviewer, timestamp, checklist, student feedback and a separate staff-only note; students cannot select this table. Current learner feedback is copied to the owned evidence record. Review and reopen actions require existing administrator/reviewer permissions and MFA. Reviews use the current version ID to reject stale decisions. Approval requires every applicable checklist item. A reason is required when returning or reopening work. Course configuration and dataset publication remain administrator-only.

The review queue filters by official learner name, task and current status, and paginates 20 current items at a time. Historical versions and decisions remain available to staff. The learner-name search covers up to 1,000 recent matching enrollments.

Assignments use the inspected workbook’s real fields and relationships: Departments[DepartmentID] to Employees[DepartmentID], then Employees[EmployeeID] to Performance/Attendance[EmployeeID]. Assignment 1 requires an EVALUATE query and validation note; assignment 3 requires two findings. No practical upload can target a timed-exam slot.

The classroom copy preserves 196 Employees, 8 Departments, 458 Performance and 1,679 Attendance records. Retained fields/cells were compared exactly with the source. Employees retains EmployeeID, HireDate, EmploymentStatus, EmploymentType, DepartmentID and WorkMode. Departments retains DepartmentID and DepartmentName. Performance and Attendance retain their pseudonymous key-based records. Direct names, emails, dates of birth and unnecessary demographic/profile/compensation fields are removed. The source workbook is stored separately in the private `course-datasets` bucket and requires staff access. The classroom copy is initially unpublished: an administrator downloads it for review and selects **Approve classroom copy for learners** in `/admin/courses`. Enrolled learners with confirmed names can then use the protected `/courses/dataset` download. Approval identity/time are recorded. The original stays staff-only after classroom publication.

The one-time import policy allowed insertion of exactly two random paths until an absolute expiry; it was removed immediately after import. Neither source workbook nor its personal data is committed to Git. Storage files must be imported separately for a fresh environment; migration history contains configuration and hashes only.

Additional SQL tests cover 0→25→50→75 percent through recorded approvals, partial practical completion, return/resubmission/history, stale review rejection, server-only finalization, student isolation, private notes and dataset publication/original restrictions. Live Google consent, signed upload transfer and human report review still require a real test learner/staff session.

## Environment and end-to-end checks

Existing production variables: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SSG_GATEWAY_SECRET` (the existing sign-in rate limiter). Keep these in local `.env.local` when running locally; do not commit values. Existing payment variables are unrelated.

Google is enabled on the connected live project. Supabase redirect allowlist must include `https://skillsetgoedu.in/auth/callback`; Google OAuth authorized redirect must include `https://lozjezqbbdzpkxmxfjre.supabase.co/auth/v1/callback`. For local OAuth tests add the intended local callback and use a validated `SITE_URL` for that environment. Google consent audience/test-user restrictions must allow the test account.

Automated tests exercise the actual SQL migration in PostgreSQL/PGlite with platform auth/storage schemas represented by fixtures. They cover OAuth-only access, duplicate prevention, Unicode and name correction/issuance lock, private file ownership, staff MFA review, stale review prevention, grade/role write denial and progress calculation. These tests do not substitute for completing a real Google consent screen and browser callback with a test learner.
