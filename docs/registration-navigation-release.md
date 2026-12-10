# Course registration and session navigation

Prepared on `feature/powerbi-assessment-certificates`. These changes are local and have not been pushed, merged, applied to the hosted database or deployed. The earlier assessment and Store release requirements still apply.

## Navigation

The root layout waits for the existing verified Supabase session before selecting navigation. The public Home / Internships / Courses / Verify / Sign In / Get Started panel renders only for a confirmed signed-out session. An unavailable session does not fall back to a public menu. The same session context controls the desktop panel, mobile drawer and public footer navigation.

Authenticated admins and reviewers get existing workspace destinations; their dashboard/sidebar and MFA checks remain intact. Course students get Home, Your Progress, Tasks, Stores and Settings after registration. On the portal itself the existing course tabs provide that navigation without a second header copy. Incomplete course registrations get only the registration destination and account/theme controls. Unknown or pending signed-in accounts never get the public panel and gain no new permissions.

The Google callback and recovery transition suppress navigation. After callback verification the browser loads the resolved internal workspace with the new session, avoiding a cached signed-out layout. The session endpoint is private/no-store, and the provider rechecks after route changes, focus, visibility restoration and browser pageshow. A public drawer unmounts on a signed-in state change. Pagehide hides stale navigation before a back-forward cached document can be shown; the verified result is committed before revealing navigation again. Sign-out revalidates the root layout. The existing session-refresh proxy now covers public HTML pages too, so an expired session can be refreshed before a direct public-page render.

Already signed-in course/admin/staff users visiting a sign-in page are sent to their workspace. In-progress sign-in/registration does not show the five course tabs.

## Course registration

Google course entry creates/reuses the existing course enrollment and opens `/courses/power-bi-applied-analytics/registration` until registration is complete. The form shows the trusted Google email read-only and prefills an already-confirmed certificate name. It collects international phone, country, institution, degree, specialization and academic year; LinkedIn is optional. The Unicode name preview remains course-specific. Existing issued names stay protected.

The form links to the published Privacy, Refund and Terms pages, displaying each actual version and publication date. Consent starts unchecked. Continue stays disabled until the required details and explicit consent are valid. The server validates everything again, selects identity from the verified session, and atomically updates the existing profile, confirms the course certificate name, sets a course-scoped completion timestamp and inserts the exact accepted policy IDs/timestamps. Retries create no duplicate acceptance records. If policy publication changes during registration, stale consent is rejected and the form requires a fresh review. No staff/internship role or enrollment is granted by registration.

Incomplete learners are redirected even when opening a portal tab directly. Database ownership checks also prevent direct course file access, uploads, exam actions and Store access until completion. Returning completed registrations go to Home. Save failures retain entered values and offer retry. Desktop fields use two columns; mobile uses one. Existing course progress, results and credentials are preserved.

## Google button icon

The shared `GoogleSignIn` component now includes the same local full-color Google icon on every Continue with Google button, including course entry, student sign-in, staff sign-in and pending state. The icon is decorative for assistive technology, so the accessible button name remains unchanged. The asset was obtained from Google's [official icon URL](https://developers.google.com/static/identity/images/g-logo.png), with [branding guidance](https://developers.google.com/identity/branding-guidelines) consulted. Existing Google OAuth behavior is reused.

## Navigation checks

The loopback-only `npm run test:registration-browser` harness uses the actual navigation/registration/callback components and migrated database with clearly labelled fixture admin and student accounts. It is outside the Next app and is not a production authentication bypass. Browser checks covered:

- Signed-out mobile drawer with all six public items, then student sign-in with that drawer open: no public panel or drawer in registration.
- Student and admin workspace navigation on desktop and phone sizes; no horizontal overflow observed and workspace targets at least 44px high.
- Both accounts after sign-in, refresh, direct public-page visits and Back; the public panel remained absent.
- Sign-out and Back after sign-out: public navigation returned.
- Returning registered student: callback opened Home without a second registration.

These tests simulate sign-in and staff MFA identities. They do not establish that the new hosted Google callback, real MFA, HTTP-only cookie refresh or every browser's back-forward cache has been tested in staging. Complete those with real staging student/admin accounts before release.

## Registration checks

- First-time incomplete registration; prefilled confirmed name and read-only Google email.
- Direct Tasks/portal URL redirected back to registration.
- All required fields filled with consent unchecked: Continue remained disabled.
- Consent checked with LinkedIn blank: Continue enabled and save succeeded.
- A simulated save failure retained the entered institution, other fields and consent; retry succeeded and opened Home.
- Persisted completion and one set of policy acceptances; changed-policy rejection without partial profile writes; cross-student read/write isolation and forged identity/email ignored.
- Mobile one-column and desktop two-column layout verified in the browser. Screenshots are in the parent workspace `outputs` folder.

The 24-test automated suite passes, including the existing academic, Store, payment and credential checks. Production build/TypeScript and lint pass. Local Next pages `/login`, `/courses` and `/staff/login` were inspected for the shared Google icon, and signed-out course entry had no course tabs. These local Next pages have no configured live auth credentials; their disabled sign-in state is intentional, and no real Google login is claimed there.

## Release steps

Apply outstanding migrations in order to a dedicated staging database, including `20261210205652_course_registration_navigation.sql`. Existing name-confirmed course students have no fabricated consent: they must complete the new details/policy step once. Review that rollout before production.

Use the existing Google provider and allowed callback URLs with a staging `SITE_URL`; configure staging Supabase/gateway credentials privately. Exercise the complete hosted flow with a student and an MFA-protected admin on desktop and mobile, including an expired session on a direct public URL, Google callback loading, refresh, browser Back, sign-out, policy update during submission, retry and returning registrations. Verify the accepted policy IDs and timestamps in staging. Keep the prior Cashfree sandbox and assessment release checks. Publish and deploy production only as an explicit release step.
