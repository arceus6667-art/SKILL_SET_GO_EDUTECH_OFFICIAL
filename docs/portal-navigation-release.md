# Portal navigation

Course students see their course workspace without the public site header,
footer, logo home link, or the former “Courses” back link. The five course tabs
and account sign-out remain available. Registration retains theme and sign-out.

The server proxy redirects authenticated course students from other page URLs
to their portal (or registration until complete). It preserves session refresh
cookies on redirects. Protected dataset/evidence/certificate downloads and the
authentication exchange remain available; their handlers still enforce access.
Staff public-page visits return to their existing workspace.

The client revalidates on route changes, focus and history restoration, hides
cached public navigation/content while checking, and redirects stale public
layouts. This is navigation behavior, not a replacement for database permissions.

Validation: production build, lint and TypeScript passed; five registration and
navigation tests passed. Local browser fixtures used the real navigation,
registration components and migrated SQL with student/admin test identities.
Checked student registration, portal-only navigation, refresh, Back, direct
verification URL, mobile layout, sign-out restoring the public menu, an open
mobile public drawer disappearing on admin sign-in, and staff workspace redirects.
These checks do not represent a fresh production Google/admin MFA login.
