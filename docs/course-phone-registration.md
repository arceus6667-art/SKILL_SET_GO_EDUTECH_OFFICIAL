# Course registration phone number

Course registration requires exactly ten ASCII digits, without a country code.
The form uses a numeric keyboard, a ten-character limit and the example
9876543210. The shared API validator and private database function enforce the
same rule. Previously stored profile values and completed registrations are
preserved. A prefilled Indian +91 value is displayed without its prefix if an
incomplete learner returns to the form.

All 26 automated checks, lint, TypeScript and the production build passed.
The local browser fixture accepted a ten-digit number, disabled Continue for
nine digits, saved registration and opened the portal. Direct database tests
also rejected country-code-prefixed, nine/eleven-digit and alphabetic inputs.
