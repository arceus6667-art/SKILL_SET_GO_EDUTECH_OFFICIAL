# Admin course student directory

Admin Overview includes course-wide Power BI enrolled and completed student
counts. Course management includes a separate directory above the existing
submission review queue, including learners without uploads or finished
registration. Each row shows name, verified account email, phone, country,
institution, degree, specialization, academic year, LinkedIn, academic progress,
registration state, enrollment state and enrollment date.

The directory supports literal text search, registration/in-progress/completed
filters and stable 25-row pagination. Counts are course-wide, independent of
directory searches and internship batch/domain filters. Completion requires
confirmed registration/name, both approved external certificates, all three
current approved practicals, and a persisted passing final exam. Returning work
for changes removes its completion credit.

The private read function requires an active verified administrator with MFA.
The public wrapper is security-invoker; anonymous access is revoked. Reviewers
and students cannot read these profile details. No existing RLS is relaxed and
student-facing pages/workflows are unchanged.

Validation: automated checks cover all fields, incomplete registrations,
search, pagination, 0/25/50/75/100 progress-derived counts, returned submissions,
and denial for learners, reviewers, anonymous callers and admins without MFA.
The full 28-test suite, lint, TypeScript and production build passed. Desktop,
mobile and dark-mode previews used actual table components and fictional local
learners. A fresh production admin/MFA browser session was not exercised.
