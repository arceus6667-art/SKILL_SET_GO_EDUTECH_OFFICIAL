# SSG authentication and deployment

The public site uses the dedicated SSG Supabase project. Apply the foundation migration and seed only to the approved SSG project. Do not use records or keys from another academy.

## Database

Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY from the SSG project. Create a cryptographically random 32-byte value represented as hexadecimal for SSG_GATEWAY_SECRET. Store it in the host's sensitive environment settings. Store only its SHA-256 digest over UTF-8 text in ssg_private.gateway_credentials. The application uses a publishable API key. The database gateway requires a separate capability for narrowly scoped registration, contact, credential verification and identity operations. No service-role key is needed.

Publish courses only after approval. For internal enrollment, set a capacity, open the approved batch and publish all three approved policies before accepting applications. For external enrollment, use a confirmed Google Forms HTTPS URL. The seed keeps the batch closed until enrollment is configured. Keep credentials and sample private records out of seeds.

## Google OAuth

1. Create or select the SSG Web application OAuth client in Google Auth Platform. Set the approved site origin as an authorized JavaScript origin and the SSG Supabase Auth callback as its authorized redirect URI.
2. Enable Google in SSG Supabase Authentication → Sign In / Providers. Add the client ID and secret directly in Supabase.
3. Set Supabase Auth Site URL to the approved origin and allow exact redirects for /auth/callback and /auth/recovery. Add the corresponding localhost paths only for development. Set SITE_URL to the same approved origin when using a custom domain.
4. Test with an account listed in Google's audience and then with an approved SSG learner. A new Google account can authenticate without obtaining portal access.

Production origin: https://skill-set-go-edutech-public.vercel.app
Google authorized redirect: https://lozjezqbbdzpkxmxfjre.supabase.co/auth/v1/callback
Supabase allowed callback: https://skill-set-go-edutech-public.vercel.app/auth/callback
Supabase allowed recovery: https://skill-set-go-edutech-public.vercel.app/auth/recovery

## Email and staff

Configure and test an approved SMTP provider in Supabase. Update the magic-link email template to use the redirect URL followed by the token hash and email type:

```text
{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email
```

Update the recovery email template to use:

```text
{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery
```

Provision roles and approved enrollments using verified auth user IDs. The gateway does not create profiles, grant roles or approve enrollments automatically. Enroll a verified TOTP factor for a staff account before using staff access. The privileged route boundaries require an active staff profile, an assigned staff role and AAL2.

## Validation

Vercel runs lint, strict type checking and the production build. Test OAuth consent and callback with an authorized SSG account, verify SMTP delivery, and verify that a user with no grants is denied staff access. Add an approved issued document before running positive verification in production.
