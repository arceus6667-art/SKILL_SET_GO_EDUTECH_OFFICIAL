# Power BI assessment and credential release

This work is prepared on `feature/powerbi-assessment-certificates`. It has not been merged, applied to the production database, published as an assessment window, or deployed to production. Existing coursework, enrollments, payments and live credentials were not changed.

## Implemented

The assessment section (now under Tasks in the five-tab portal) has a readiness checklist, Asia/Kolkata schedule, start action, 30-question navigator, answered count, server-anchored countdown, save state, dashboard upload progress and submit confirmation. The brief uses the actual Employees/Departments/Attendance fields, weighted attendance formula, month trend, department comparison, slicer and written observation. Its private `.pbix` bucket is separate from all three coursework slots.

One running attempt per enrollment is enforced by a unique index and an enrollment row lock. Starts and deadlines are recorded by the database, exactly 120 minutes apart. Refresh and another tab resume the same attempt. Each answer and the observation have revision numbers; stale writes return a conflict instead of silently replacing another tab’s work. Local per-tab drafts survive refresh and retry on reconnect. Only work received by the server before the deadline counts. Unsaved offline edits cannot extend the assessment.

Questions, correct choices, attempt snapshots, answers and raw grading state live in the private schema with no direct learner table grants. The student RPC returns prompts and choices without keys. Bank editing and JSON import require administrator access; operation grading, scheduling, retake authorization and result reopening reuse the existing staff roles and MFA. Imported bank counts are 6 Power Query, 6 modeling, 8 DAX, 6 visual design and 4 interpretation. Running attempts retain their original snapshots after bank edits.

The prepared seed bank is at `.private/power-bi-question-bank.json`. It is intentionally ignored by Git so the public repository does not disclose its answers. Keep an owner-controlled backup and import through Assessment operations in the target environment. CI tests use a synthetic bank if this private file is absent; local tests used the prepared bank.

Timeout finalizes saved answers and discovers successful storage objects completed by the deadline. A completed transfer can be attached after timeout if its provider-created timestamp was on time; a late transfer is rejected. The server verifies the `.pbix` container before allowing normal grading. Missing/unverified dashboards or missing observations can be finalized only as incomplete with feedback and zero operation marks. The file signature confirms the container; staff must open and assess the report itself.

Question marks are computed privately as correct answers × 2. Staff enter four bounded whole-mark scores (10/10/15/5), and the database computes the operation score and total. A graded, complete operation and total >=70 publish a pass. Until grading, the student sees Under review and no marks. Retakes require a staff reason and a new scheduled start; they never reset an existing clock. The existing five-attempt course limit remains enforced. Reopening a result is an audited staff action, and only the latest attempt can publish the enrollment’s outcome.

A passing finalized result automatically invokes the existing course credential service, rechecking confirmed name, both external approvals, all three assignment approvals, the approved dataset and passing assessment. The enrollment primary key, row lock and insert-on-conflict make repeated issuance return one ID and issue date. Revocation follows changed requirements or reopened results. An administrator can restore the same eligible credential with a logged reason; it does not create a second active certificate.

The private PDF route renders a vector landscape Certificate of Completion with the authentic logo, issuer, confirmed name, issue date, unique ID, 28 Estimated Learning Hours, the full time breakdown and a locally generated verification QR. Embedded fonts cover Latin, Devanagari, Arabic/Hebrew, several other Indian scripts, Thai and CJK. Unsupported characters fail clearly rather than changing the saved name or printing missing glyphs. Static DM Sans/Fraunces instances avoid variable-font PDF subsetting errors. Font licenses are included under `assets/certificate`.

The existing `/verify` form and URL pattern now also resolve course IDs/tokens. Its response is limited to name, course, issuer, ID, date, estimated hours and current valid/revoked status. Submitted work, email, enrollment identity and grades are not public. PDF delivery requires the owning authenticated account and a valid credential, with private/no-store responses.

## Automated database checks

`npm test` runs the existing payment, course and review tests plus the assessment and certificate tests. The actual migrations run in isolated PostgreSQL/PGlite with auth/storage schemas represented by fixtures. Coverage includes:

- Google-only course identity, official-name confirmation, returning identity, duplicate enrollment prevention, student isolation and role-write denial.
- Both certificate reviews, all three practical approvals, version history, private staff notes and progress at 0/25/50/75, followed by a passing result reaching 100.
- Scheduling conversion to Asia/Kolkata, no open window, coursework prerequisites, one attempt on repeated start, fixed 120-minute deadline and immutable question snapshots.
- Saved answers, stale second-tab revisions, answer-key secrecy, no late edits, background timeout, on-time versus late file timestamps and missing-operation finalization.
- Staff/MFA boundaries, recorded retake authorization, 69 fail versus 70 pass under the new rule, private grades before publication, invalid issuance, repeated issuance and revocation after reopened grading.
- PDF generation for Latin, Devanagari, Arabic and CJK names, rejection of revoked records and a verification-only QR target.

## Browser and PDF checks

The existing live Google-authenticated course profile was inspected read-only: the confirmed name, read-only email and 0% course state resumed correctly. The live sign-in/provider path and existing internal callback remain unchanged.

`npm run test:exam-browser` starts a loopback-only isolated UI environment at `http://127.0.0.1:5317`. It renders the real assessment component against the actual migrated database rules, with clearly labeled fixture identity and a local file provider. This harness is outside the Next app and is not a production authentication bypass. Browser checks confirmed start, answer/observation autosave, refresh recovery, the same attempt/deadline in a second tab, upload progress, and timeout retaining saved work and the completed transport fixture. The uploaded QA container is not a finished Power BI report; no human dashboard assessment is claimed.

Certificate test PDFs were rendered and inspected for layout and Unicode glyphs. The rendered PDF’s QR was decoded and matched its exact verification URL. Metadata/title, one-page landscape output and the 28-hour wording were checked. Samples are visibly marked SAMPLE - NOT A LIVE CREDENTIAL and use an invalid example domain.

These local checks do not establish a full new assessment journey through hosted Google Auth, Supabase Storage and Vercel. That remains a staging release check, not a completed production integration claim.

## Explicit staging release

1. Use an isolated Supabase test project or approved staging clone. Do not copy production learner identities, submissions or payments just to make fixtures. Configure the existing `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SSG_GATEWAY_SECRET` for that environment; the gateway digest must match its private credential record. No new service-role key is needed.
2. Install the existing course foundation/submission migrations and then `20261210184907_power_bi_assessment_credentials.sql`. Inspect before applying. The new scoring constraint deliberately refuses an old passed 23/30 record without a finalized 70/100 operation-based assessment; resolve any legacy nonempty results explicitly rather than converting them silently.
3. Upload the approved classroom workbook to the target private dataset bucket and approve it through an authorized administrator. Keep the original restricted. Provision test staff through the existing trusted staff workflow and require MFA; never grant staff roles through enrollment.
4. Deploy this branch to a Vercel preview linked to the isolated database. Set `SITE_URL` to that exact HTTPS preview origin. Configure the staging Google provider, add that origin’s `/auth/callback` to the Supabase redirect allowlist, and add the staging Supabase `/auth/v1/callback` to the Google client’s authorized redirects. Ensure the Google consent audience allows the two test learners.
5. Import the private 30-question bank through `/admin/courses/exam`. Inspect the questions, correct choices and counts. Schedule a test window in Asia/Kolkata. Publication is a separate checkbox; no production schedule is seeded or opened by this migration.
6. Enable Supabase Cron and explicitly run `supabase/releases/power-bi-exam-cron.sql` in the reviewed target database. It installs a once-per-minute timeout worker. Confirm the job is active and inspect its run history. The exact deadline is still enforced on every student write/read; cron materializes unattended timeout status within its polling interval.
7. With real test Google accounts, repeat entry/name confirmation, all five upload/review steps, isolated downloads, 0/25/50/75 progress, scheduling, autosave, reconnect/second tab, a real `.pbix` transfer, timeout, 69/70 grading, 100%, repeated issuance, authenticated PDF download and QR lookup. Check another learner cannot fetch the PDF or exam operation. Confirm public verification has no email, grades or work links.

## Explicit production release

Only after staging acceptance and an explicit release decision: back up the target database, confirm legacy-result compatibility, apply the reviewed migration, deploy the reviewed commit to the production project, import/review the private bank, enable/verify the timeout job, and publish the intended assessment schedule. Keep the new window unpublished while configuration is incomplete. Roll back the application by selecting the prior deployment if necessary; preserve attempts, answers and issued records rather than deleting them during rollback.

No new production schedule, cron job, migration, deployment or credential was created as part of this implementation turn.
