# Course completion email

Issued Power BI completion credentials create a durable private email job. The message uses the official certificate name, the existing certificate ID and issue date, a public verification button, the portal link and the exact generated certificate PDF. Grades, email addresses of other learners and submitted work are excluded. Template content is in `lib/course-completion-email.ts`; the template version is recorded with each job.

The sender is fixed to `noreply@skillsetgoedutech.in`. Existing academic eligibility, certificate issuance, revocation, exam grading and leaderboard rules are unchanged. Uploading a file alone does not send a completion email. Only an issued, valid Power BI credential with currently completed academic requirements and a confirmed recipient is deliverable.

## First delivery

The original three valid credential holders were sent individual congratulations messages with their own PDFs through the connected Official SSG Gmail mailbox. One additional learner completed the course during implementation, so four messages were sent. Gmail confirmed SENT for all four, and Sent-folder attachment metadata matched all four generated PDFs. Each provider message ID and send timestamp is recorded in the private queue and course audit. Sending confirms Gmail acceptance, not recipient inbox placement or reading.

## Activate future unattended delivery

No new email platform is required. Enable Gmail API in a Google Cloud project. Create an OAuth web client and authorize **the noreply mailbox**, requesting offline access for `https://www.googleapis.com/auth/gmail.send` and `https://www.googleapis.com/auth/userinfo.email`. Store these server-only values in Vercel production:

- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN` (issued for the noreply mailbox)
- `CRON_SECRET` (a separate random secret of at least 32 bytes for the scheduled worker)

These values are absent at release. The ChatGPT Gmail connection enabled the initial sends but does not give the website an OAuth refresh token. The existing Google sign-in provider is not a mail authorization. No ordinary Google API key, learner OAuth token, Cashfree key, Resend account or extra Supabase service-role key is needed. Do not put tokens in chat, GitHub or NEXT_PUBLIC variables. For an external OAuth app, complete the production consent/verification setup appropriate to the account and scopes; temporary testing refresh tokens may expire.

The worker refreshes authorization and checks the authorized mailbox is the exact verified noreply address before claiming a delivery. Missing configuration leaves jobs queued and returns `not_configured`. Authorization failure leaves the queue untouched. Deployment must be refreshed after adding environment values.

See [Gmail sending guide](https://developers.google.com/workspace/gmail/api/guides/sending) and [Google OAuth web-server guide](https://developers.google.com/identity/protocols/oauth2/web-server).

## Dispatch and recovery

After-response dispatch is attempted after grade publication/restoration, course review/bulk approval and verified coursework uploads. The database job survives failures of this best-effort wake-up. A protected Vercel daily catch-up runs at 03:00 UTC (08:30 IST), processing up to 10 jobs. Larger backlogs need additional authorized worker invocations. If faster guaranteed catch-up is needed, configure a more frequent scheduler supported by the hosting plan; no paid scheduler was purchased.

The worker endpoint is `GET /api/cron/course-completion-email` with `Authorization: Bearer <CRON_SECRET>`. Do not expose it through a public UI or include secrets in URLs. It returns aggregate counts only and never recipient data. The database RPC is a scoped, server-secret-gated capability, not a general service-role connection. The private queue has RLS and no student/staff table grants.

A unique job per certificate and atomic claim prevent parallel sends. Successful sends are idempotently recorded. A render failure before any Gmail send can be retried safely. A timeout, uncertain provider result or interrupted processing is held as `needs_attention`, never blindly resent. An operator must reconcile Gmail Sent using the stable certificate Message-ID or certificate attachment ID, then record the provider message ID or explicitly requeue only after confirming no send occurred. Revoked/ineligible credentials are cancelled on claim. Already-sent mail cannot be recalled by credential revocation; the verification page always supplies current credential status.

Private operational query (database administrators only):

```sql
select document_number, status, attempts, sent_at, provider_message_id, last_error
from ssg_private.course_completion_emails order by created_at desc;
```

## Validation

Tests cover escaped Unicode HTML, header injection rejection, exact PDF MIME attachment, private queue access, wrong server secret, duplicate issuance, parallel claim prevention, stale claim tokens, idempotent completion audit, safe pre-send retries, uncertain-delivery holds and revoked credential cancellation. Existing course/exam regression tests remain in place. Real unattended Gmail API dispatch still requires the production OAuth values above; initial real sends used the connected mailbox.
