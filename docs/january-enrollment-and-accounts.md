# January 2027 enrollment and student accounts

January intake is published using the existing portal and Cashfree workflow. Registration closes at **14 January 2027, 23:59:00 Asia/Kolkata** (18:29 UTC). The homepage countdown uses this same persisted timestamp. The cohort starts 15 January and completes 12 February at 23:59:59 IST. The existing default capacity of 120 is used because internal cohorts require a configured capacity. No historic transactions or student grades were changed.

The three approved institutional templates are Completion Certificate, Letter of Appreciation and Letter of Recommendation, version `2027.01.institutional-v1`. Their issuing office is Academic Administration, Skill Set Go Edutech. No individual signature, employer claim or invented performance assessment was added. Dates, student name, domain, unique document number and verification QR come from verified records.

## Admin-created students

Open Admin > Internship operations > Students > Create a student account. Enter the official name, email, unique User ID, temporary password and confirmation, domain, cohort and access reason. Explicitly authorize the enrollment. This records an administrator-authorized admission and never creates a fake paid transaction. Existing email identities are refused by the create-account operation so their passwords cannot be overwritten accidentally. Existing paid-application provisioning remains available separately.

The server requires active administrator access and current MFA, checks registration dates, reserves one creation job and assigns only the student role. A trusted Edge Function creates the Supabase Auth identity. Duplicate requests resume the same job/enrollment. Temporary passwords are not stored in application tables, audit logs or API responses.

Students sign in with their User ID or email and the temporary password. The application requires a new password and confirmation before portal access. The password change is saved in Supabase Auth; the server checks that the original password record has actually changed before clearing first-login restrictions. Students can also visit `/auth/password` later to change their own password. Passwords must be 12–128 characters.

## Verification scope

Automated checks cover administrator MFA, service-only account binding, duplicate requests, student-only roles, blocked access before password change, rejection of a premature setup-complete request, resumed access after an actual Auth password-record change in the isolated fixture, deadline boundaries and three active templates. Existing internship, payment and course regression tests also run.

A browser journey with fictional identities and the actual components/SQL submitted all four weeks, recorded four staff approvals, verified three synthetic credential records, confirmed early issuance stayed locked, advanced only the isolated test clock beyond the cohort end, generated all three PDFs and downloaded each file. Retrying preserved exactly three documents with the same identifiers. The supplied universal guidance PDF was used solely as synthetic evidence in this local fixture; no real external credential was claimed or approved.

The browser journey uses a loopback test transport for identity/file storage. It does not prove live invitation delivery, real payment processing or a real user's password login. Real student records, production time and production final documents were not changed for testing. Password controls were tested through isolated backend checks; no real user's password was entered or changed during browser automation.
