# Featured course and mobile layouts

The homepage leads with Power BI Applied Analytics, the official product icon,
28 estimated learning hours, and an Open course portal action pointing directly
to the existing protected portal. Guests continue through the existing Google
entry; signed-in course students retain the portal-only navigation policy.
Internships remain available as the secondary homepage action.

On phones, the five course tabs become a fixed bottom navigation bar with icons,
labels, an active state and safe-area padding. Course content reserves space
below its last action. Progress, evidence uploads, assignments, Store cards,
profile forms and examination controls use narrow layouts and larger controls.
Shared public forms use 16px inputs; mobile sign-in shows the form before its
introduction. Enrollment notices no longer cover phone content. Public menus,
footer links and administration filters receive touch/width improvements.
The internship domain selector uses a shrinkable grid and a stacked action on
phones so long catalog options cannot expand the registration page.

Validation: production build, TypeScript and lint passed. Browser layout previews
checked 320px/390px phone widths, a 768px tablet and a 1440px desktop. Actual
portal components were rendered with fictional records for Home, Your Progress,
Tasks (including the assessment readiness panel), Stores, Settings and course
registration. No horizontal overflow was observed in these portal previews.
The homepage was checked at narrow and desktop sizes. No payment or assessment
was submitted. Full Google/payment/course-completion flow verification is
deferred at the user's request; these are responsive layout checks.
