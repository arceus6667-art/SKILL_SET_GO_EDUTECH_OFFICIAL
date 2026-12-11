# Portal tab performance

Previously every course tab selected a new server-rendered URL, repeating auth,
enrollment and course queries before the next panel appeared. The portal now
loads its authorized panel content once and switches views locally. Native
history retains deep links and Back/Forward. Modified clicks still open normal
links. Next-action and account links to a course tab use the same transition.

Panels mount on their first visit and stay mounted while hidden, preserving
unsubmitted form text, file selections and the assessment component. The exam
reconciles its attempt and server clock immediately when Tasks first mounts.
After one minute, a tab click can refresh saved status in the background while
the selected panel remains usable. Upload, payment and grading permissions,
server deadlines and server action validation remain unchanged.

React request memoization deduplicates course/session reads only within one
server render; it does not share authenticated data across users. Navigation
session checks deduplicate simultaneous focus/visibility requests, and a
confirmed sign-out clears the course view and returns to course entry.

Validation: used actual Next.js with the production navigation components and
fictional panel content. A 500ms server-render delay made repeat requests visible.
After hydration, rapid switching through all tabs preserved a DAX draft and
did not generate per-tab server page requests. Back/Forward, a next-action hash
link, refreshed deep links and mobile bottom navigation also worked. Production
Google account/network latency was not benchmarked; no timing percentage is
claimed. Private preview files are excluded from lint and TypeScript inputs.
All 26 automated checks passed, including enrollment isolation, academic progress,
server exam deadlines and payment authorization. The production build passed.
