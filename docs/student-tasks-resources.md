# Student Tasks and Resources

This phase extends the existing enrollment-scoped student portal. Use the deployed migration `20261203032519_student_tasks_resources.sql` alongside the prior migrations. Existing modules, assignments and submission summaries are retained.

## Publishing and enrollment

- Publish a weekly module and its assignments for the correct domain and batch. The portal shows weeks 1-4 by default and adds later configured weeks. An assignment requires at least one enabled submission method to accept work.
- Fill in the assignment instructions, learning objectives, practical tasks, expected deliverables, and submission requirements when approved. Strict deadlines block new work after the published deadline. A flexible assignment accepts late work. An extension should be applied through a staff-controlled deadline change.
- Publish resource rows only for authorized and legally distributable material. General resources leave all scope fields empty. Domain, batch and module scopes may be combined when needed. Upload private files to `learning-resources`, or add approved HTTPS links. Add approved assignment guides through `assignment_resources`.
- No academic content, student accounts, assessments or files are seeded.

## Submissions and review

The student upload endpoint caps each file at 4 MiB or the assignment limit if smaller, with a maximum of eight files per attempt. It validates file type and content signature, reserves a private object path, and reports completion after Supabase receives the file. An incomplete upload can be resumed by selecting the same file. Draft cleanup removes only retired upload slots and their objects. Valid draft and submitted files are preserved. Download links expire after one minute.

Submitting checks the latest draft, verified identity, enrollment, publication, deadlines and Storage metadata in a transaction. It preserves earlier attempts and updates the existing Today and Schedule submission summaries. Withdrawal is available when enabled, until review begins.

The private `ssg_private.record_assignment_review` function is the staff workflow contract. A future trusted backend should authenticate the staff actor and establish assignment-review authorization before invoking it. The function validates the staff identity, transition and marks, preserves historical reviews and updates the student's summary and notifications. It has no browser role grants. Today displays submitted, assessed and approved weeks separately.

## QA coverage

- Rollback-only SQL fixtures exercised all 12 domain mappings, unpublished assignment and guide visibility, enrollment separation, draft persistence, resume slots, incomplete uploads, persistence, duplicate attempts, strict and flexible deadlines, revision, staff marks and feedback, and cross-student file denial.
- Fourteen local assertions exercised file content signatures, extension and size checks, and HTTPS URL validation.
- The live site requires an approved active learner and approved published course material for complete signed-in browser and upload/download validation. Production test fixtures were rolled back.
