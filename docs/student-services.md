# Certification, Support and Profile

The student workspace now implements all seven tabs. Certification reads actual completion, entitlement, payment and credential data for the selected enrollment. Support keeps conversations private and sends a notification for a visible staff reply. Profile edits use optimistic version checks and preserve official legal names, student IDs and issued credential records.

## Data and staff operations

Apply the migrations in order:

- `20261203033702_student_services.sql` extends enrollments, profiles, issued documents and support tickets. It creates document entitlements, completion approvals and support messages.
- `20261203034228_support_policy_columns.sql` permits the Support message policy to evaluate the parent ticket owner. Existing ticket RLS still confines this column to the authenticated owner.

Set the passing percent and assign approved document entitlements on the relevant enrollment. Attach approved PDF files to private Storage under the enrollment ID with a template version. Prior issued records and file paths remain valid under their original policy. Private staff operations have no authenticated browser grants. The future staff server must verify the staff identity, MFA, role and decision scope before calling `ssg_private.workspace_staff`. Student support creation is limited to four new tickets in 15 minutes and twelve replies in the same window. Optional support attachments are not configured.

## Production validation

| Check | Status | Evidence |
| --- | --- | --- |
| Lint, strict TypeScript, production build | PASS | Vercel production build completed. |
| Signed-out Certification, Support and Profile | PASS | All three routes redirected to sign-in. |
| Google OAuth initiation | PASS | Google displayed its sign-in prompt. |
| Successful Google login, registered or new applicant routing, password, magic-link delivery, suspended-account and full sign-out flows | BLOCKED | A suitable approved identity, enrollment and authenticated test session are required. Invalid magic-link rejection passed in the live browser. |
| Assignment submit, staff assessment, revision, approval | PASS | Rollback-only database tests across the Tasks and Certification phases. |
| Completion and verification | PASS | Rollback-only checks covered submitted versus assessed work, threshold rejection, approval, PDF metadata, existing issuances, revoked and expired states, and limited public verification fields. |
| Support | PASS | Rollback-only checks covered creation, idempotency, replies, notifications, throttling, resolved-thread rejection and hidden staff notes. |
| Profile | PASS | Rollback-only checks covered saving, stale write rejection, URL validation, official name preservation and cross-student denial. |
| Private document and data isolation | PASS | Rollback-only tests confirmed enrollment, payment, support, profile and Storage isolation. |
| Handling and display validation | PASS | 18 local assertions passed for credential states, profile validation and currency display. |
| Signed-in portal browser flows, authenticated responsive and theme walkthrough, actual PDF bytes | BLOCKED | Production has no active learner enrollment or attached issued PDF. |
| Optional support attachments | NOT CONFIGURED | The support form accepts text and categories. |

All test records and Storage metadata fixtures were rolled back. No credential files or personal production records were fabricated or modified.
