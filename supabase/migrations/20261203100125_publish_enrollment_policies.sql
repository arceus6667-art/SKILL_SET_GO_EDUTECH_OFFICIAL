lock table public.policy_versions in share row exclusive mode;

update public.policy_versions
set published_at = null
where kind in ('terms', 'privacy', 'refund') and published_at is not null;

insert into public.policy_versions (kind, version, body, published_at) values
('terms', '2026-12-03', $terms$Eligibility and enrollment
Skill Set Go Edutech offers a one-month virtual Digital Skills Internship. Review your selected domain, published batch dates and the program details before paying. Provide accurate registration information, including your name as it should appear on official documents. Enrollment is confirmed after payment and registration verification.

Fee and cancellation
The enrollment fee is ₹500. Once payment is successfully processed, the fee is non-refundable for voluntary cancellation, non-participation or a change of mind, except where a refund or other remedy is required by applicable law. See the Refund Policy for payment discrepancies and service issues.

Participation and credentials
Keep your login secure, follow academy instructions and submit your own work. Access and the offer letter are subject to enrollment verification. Completion credentials depend on successful completion and applicable assessment and approval. Internship enrollment does not guarantee employment or placement.

Help
Contact admin@skillsetgoedutech.in or use the Contact and Support page for questions, accessibility concerns or complaints.$terms$, now()),
('privacy', '2026-12-03', $privacy$Information we use
We collect the information you provide when applying, including your name, email address, checkout mobile number, LinkedIn profile, selected program and motivation. We also process account, enrollment, assessment, issued document, support, policy acceptance and payment reference records as needed to deliver and administer the program.

How information is used
We use this information to verify and process applications and payments, provide academy access, communicate about your enrollment, assess work, issue and verify credentials, respond to support requests, maintain security and meet legal obligations.

Service providers
We use providers for hosting, authentication, email delivery and payment processing. Cashfree processes payments through its hosted checkout. Skill Set Go Edutech does not collect or store full card numbers, CVV or UPI PINs. Google handles identity verification if you choose to sign in with Google.

Retention and requests
We retain records for the time needed to provide services, support credential verification, resolve disputes and meet applicable obligations. Contact admin@skillsetgoedutech.in to request access, correction or deletion where applicable, or to raise a privacy concern.$privacy$, now()),
('refund', '2026-12-03', $refund$Enrollment fee
The ₹500 enrollment fee is non-refundable once successfully paid if you cancel voluntarily, decide not to participate or change your mind.

Payment discrepancies and service issues
Contact us if you believe you were charged twice, a failed payment was debited, your batch was cancelled without the agreed service being provided, or you did not receive the service as agreed. We will review the payment and service records. Refunds or other remedies required by applicable law remain available.

How to request a review
Email admin@skillsetgoedutech.in or use the Contact and Support page. Include your registration email, application or payment reference, transaction date and a brief description. Keep card details, CVV and UPI PIN out of your message. Any approved refund will be processed through the original payment channel where available.$refund$, now());
