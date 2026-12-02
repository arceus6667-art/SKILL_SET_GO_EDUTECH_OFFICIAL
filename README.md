# Skill Set Go Edutech

Public Next.js App Router website for Skill Set Go Edutech. Vercel builds with Node.js 22.

```sh
npm install
npm run dev
npm run lint
npm run typecheck
npm run build
```

Copy `.env.example` to `.env.local` for local configuration. Vercel reads its project environment variables and runs lint, strict type checking and the app build through `vercel.json`.

## Configuration

See [auth and deployment](docs/auth-deployment.md) for SSG Supabase, Google OAuth, SMTP and Vercel setup. The schema is versioned in `supabase/migrations/`. The seed publishes the existing twelve programme summaries and keeps registration closed until the enrollment method is approved.

`lib/public-data.ts` reads published programme, course, batch and policy data. `lib/supabase/server.ts` holds the server-only gateway configuration. Workspace boundaries verify identity, roles, enrollment and staff MFA without providing dashboards. Keep secrets in the deployment environment. Review [policy drafts](docs/policy-drafts.md) before publication.
