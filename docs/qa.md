# Public gateway validation

| Test | Status | Evidence or remaining setup |
| --- | --- | --- |
| Homepage, navigation and public routes | PASS | Production build generated public pages and metadata. Live navigation was exercised for the internship catalogue, enrollment, policy, verification and sign-in. |
| Twelve internship cards and detail routes | PASS | Production rendered all twelve cards and generated all twelve detail routes. A live search narrowed the catalogue to Mechatronics and opened its detail route. |
| Internal application, duplicate and capacity rules | PASS | A rolled-back SSG database test created an application, rejected a duplicate and enforced a one-seat limit. No test identities, batches or support tickets remained. |
| Live internal registration | NOT CONFIGURED | The seeded batch is closed. Internal intake requires approved policies, capacity and an open batch. |
| Approved Google Form | NOT CONFIGURED | No approved external URL supplied. |
| Closed registration | PASS | Production displayed the closed batch upon programme selection. |
| Google sign-in | BLOCKED | The live site reached Google. Google returned redirect_uri_mismatch for the SSG Supabase callback. The OAuth client's redirect list requires owner access. |
| User ID and password | BLOCKED | No approved SSG test identity with password and student ID was supplied. |
| Email magic link and password recovery | NOT CONFIGURED | Production SMTP delivery and token-hash email templates have not been validated. |
| Account verification screen | PASS | A signed-out visit displayed session verification and resolved to a recoverable inactive-session message. |
| Authorized workspace loading and role routing | BLOCKED | Successful authenticated student, administrator and reviewer routing requires approved SSG accounts. |
| Unauthorized staff access | PASS | A signed-out visit to /admin redirected to staff sign-in. |
| Verification | PASS | Database tests returned valid and not-found results. A live nonexistent document number returned no match. Production has no confirmed issued document for a positive live test. |
| Policy links | PASS | The live privacy route displayed the unpublished-policy state. Draft policy text is versioned separately. |
| Support persistence | PASS | A rolled-back database test successfully recorded a support request. |
| Mobile layout and dark mode | PASS | Staff sign-in fit a 390 px viewport without horizontal overflow and the theme toggle changed the active theme. |
| Strict type check, lint and production build | PASS | Vercel completed the build and marked the deployment ready. |

The security advisor reported informational findings for intentionally access-restricted tables with RLS enabled and no client policies. The public gateway is an invoker function. Its privileged implementation is in the non-exposed schema and requires a server-only capability.
