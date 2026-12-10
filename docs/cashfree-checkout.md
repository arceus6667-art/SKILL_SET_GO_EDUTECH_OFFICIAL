# Fixed-price enrollment and Cashfree

The official public site uses INR 500 per enrollment (50000 minor units), including the seven benefits shown on the homepage. No extra completion-document charge is added. Completion and profile approval remain mandatory.

Production Vercel project: skill-set-go-edutech-public. Custom domain: https://skillsetgoedu.in. Database: dedicated SSG project lozjezqbbdzpkxmxfjre. Do not use the separate course-portal database.

Required server-only settings: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SSG_GATEWAY_SECRET, CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_ENV (production or sandbox), and optionally SITE_URL (defaults to the official custom domain). Existing secret entries were retained; their plaintext was not requested or copied into this repository.

Apply the cashfree_checkout migration after the foundation migrations. It adds a payment environment column, restricted gateway operations and fixed domain fees, and reopens the existing December batch until one second before its configured start. Capacity and individual programme publication controls are preserved. Configure the next approved batch when this one starts; do not silently invent future dates or unlimited capacity.

Application submission sets a signed, expiring, HttpOnly capability cookie. Checkout reads that cookie, reserves an order with a fixed server amount, and reuses the same Cashfree order on retries. Cashfree checkout uses its official JS SDK. An expired/terminated order is replaced only after checking its provider status. Customers can resume at /payment/return in the same browser. A lost/expired capability requires support verification; application references alone do not expose customer information through a public endpoint.

Cashfree webhooks: https://skillsetgoedu.in/api/payments/webhook. The notify URL is also passed during order creation. Whitelist skillsetgoedu.in in Cashfree's merchant dashboard. API credentials and environment must match. Verify production approval with the merchant owner.

The webhook authenticates the raw body and timestamp using HMAC. Both webhook and return flows retrieve the order from Cashfree, require PAID, INR and exactly 500, and record confirmation idempotently. Client-return parameters never mark a payment paid. Sandbox and production records are isolated. Existing profile validation, staff approval and manual offer-letter/portal delivery are retained; this change does not implement an email fulfillment worker or auto-approve enrollment.

Checks: npm test validates signed capability tampering/expiry, webhook tampering, PostgreSQL order deduplication, fixed pricing, paid-state idempotency, environment separation, renewal, and denial of direct anonymous payment-table access. npm run lint, npm run typecheck and npm run build validate the app. Test actual Cashfree checkout using merchant-approved test credentials before claiming a real transaction succeeded. Do not make a real charge as part of release verification.
