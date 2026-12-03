# Student workspace phase one

Production route: /student. The seven workspace tabs are URL-backed, and the enrollment query parameter anchors navigation to an authorized enrollment. The enrollment selector remembers the student's preferred enrollment. An explicit unauthorized enrollment never falls back to a different one.

## Provisioning existing records

- Students need a verified Supabase Auth identity, an active profile, an assigned student role, and an active or completed enrollment. Use the existing Auth user ID. Google sign-in does not create student profiles or enrollments.
- Add published weekly modules, assignments and optional milestones for the student's domain and batch. Use timestamps with a time zone. Today and Schedule display dates in Asia/Kolkata. A required week counts as submitted once each published required assignment in that week has an actual submission timestamp.
- Batch-specific and global published announcements appear on Today. Notification records are enrollment-scoped and can be produced for approval, assignments, reminders, assessment, issuance and announcements. This phase provides the notification data model and inbox. Event producers and scheduled reminders are reserved for later workflows.
- Upload genuine issued offer-letter PDFs to the private `ssg-student-documents` bucket. Set the owning issued document row's `student_storage_path` to the object path and associate it with the correct enrollment. The download uses the student's session and checks both the issued record and Storage access. Existing issued records without an attached file remain in place.
- Assignment links resolve to the authorized Tasks boundary with the assignment title and deadline. The complete Tasks, Resources, Certification, Support and Profile experiences are reserved for later phases.

## Validation

| Check | Result |
| --- | --- |
| ESLint, strict TypeScript and production build | Passed on Vercel |
| IST date boundaries, Sunday starts, leap dates, cross-year weeks and scoped links | 13 assertions passed |
| Assignments, submissions, issued documents, storage objects and notifications | Rollback-only SSG checks confirmed published and owner/enrollment-scoped access |
| Student changes to enrollment, submission progress or notification content | Database permissions denied these writes |
| Test fixture cleanup | Verified zero test identities and storage objects remained |
| Existing Google identity, student ID/password, magic link and new-user flow | Successful end-to-end runs require approved test identities and working provider settings |
| Student-facing data, attachment delivery, refresh, theme, sign-out and mobile layout | Implemented. Signed-in browser verification requires an approved active enrollment and real records. |

No student enrollment, content, notification or document was seeded. Supabase production currently requires approved learner and content provisioning for a positive end-to-end portal test. See [authentication setup](auth-deployment.md) for Google redirect and SMTP requirements.
