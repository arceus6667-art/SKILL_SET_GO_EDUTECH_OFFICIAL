# Course approval policy and profile correction

Power BI coursework uses an administrator-controlled Automatic or Manual approval mode. The initial release sets Automatic as requested. The admin course-management page includes Save approval mode and Approve All current course submissions.

Automatic mode accepts a completed, server-validated upload immediately under course policy. It is explicitly labeled policy acceptance, not manual academic assessment or issuer verification. The trigger runs only on the current submission version, after the existing authenticated upload finalizer. Private storage, file format/size validation, evidence ownership and submission history are preserved. Missing or failed uploads cannot become approved evidence. Human reviewers can still request corrections. Manual mode keeps new work in the existing review workflow.

Approval events record the method, submission version and time. Automated events have no invented human reviewer or checklist. Bulk actions record the administrator and waive current outstanding reviews under policy. Repeating the action does not duplicate approvals. Changing to Automatic also accepts the existing successfully uploaded backlog. Old versions and decisions remain available to staff.

The release accepted 10 outstanding current submissions. Production then contained 61 approved current coursework submissions with none pending review or returned. Exact objective/practical/final exam aggregate scores were unchanged across the migration. Course credentials remained at 3. This approval change does not grant passing exam results or invent grades.

## Student corrections

The registration state is calculated from persisted name confirmation and required profile details, not just an old registration timestamp. Empty or placeholder names such as Pending cannot unlock course resources. Students see Edit your profile to proceed, a list of specific fields to correct, the read-only Google email and a certificate-name preview. They must explicitly confirm the official name and accept policy versions before saving. Unicode names remain valid. Names on already-issued credentials keep the existing staff correction rule.

At release, 20 enrollments needed profile correction. Their identities, enrollments, uploaded work, policy history and exam records were not deleted or fabricated. The course portal, APIs and private-resource ownership checks require completed registration. Saving valid details unlocks the existing Home tab immediately.

## Actual exam results

The existing 120-minute timer, 30 questions, objective answer grading and practical rubric are preserved. After submission, the real MCQ score /60 and the actual dashboard Submitted / Not submitted status are returned immediately. The student screen says Assessment submitted. No arbitrary 85–97 range, file-presence bonus or invented practical grade is used. An unassessed dashboard has no claimed practical mark or overall /100 result. Existing finalized results remain unchanged; the final certificate and leaderboard still require the recorded passing assessment.

Open student portals include coursework versions and decisions in their refresh revision, so bulk approvals become visible on the next normal refresh/focus cycle without requiring an exam-grade change. Own-upload finalization refreshes the portal immediately.

## Tests and limits

42 automated tests passed, including automatic upload acceptance, manual mode, bulk action idempotency, admin MFA, reviewer/student denial, storage/evidence rules, current-version history, 0–75 percent coursework progress, placeholder-name gating and correction, Unicode names and exact objective exam scores. Production build, TypeScript and lint passed.

The Noupe embed deployment is READY and the requested embed script returns HTTP 200. The shared layout configures one script loader; HTML serialization also references it in framework data. Provider JavaScript and the agent endpoint were checked separately. Browser automation could not attach to either the in-app browser or the native browser during this session, so visible chatbot interaction and the new admin controls were not represented as browser-tested. No real student's work was graded using synthetic marks.
